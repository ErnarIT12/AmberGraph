//! multilingual-e5-small (MIT) on candle (pure Rust, CPU): download, verification and inference.
use super::embed::{normalize, Embedder, Kind};
use super::{Error, Result};
use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::xlm_roberta::{Config, XLMRobertaModel};
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    path::Path,
    sync::{Arc, Mutex},
};
use tokenizers::{PaddingParams, PaddingStrategy, Tokenizer, TruncationParams};

pub const NAME: &str = "multilingual-e5-small";
const BASE_URL: &str = "https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3";
/// Approximate download size (UI hint only; integrity comes from the SHA-256 pins).
pub const BYTES_TOTAL: u64 = 487_724_985;
const MAX_TOKENS: usize = 512;

pub struct Pin {
    pub name: &'static str,
    pub sha256: &'static str,
}

/// Pinned SHA-256 of every model file. An empty digest is never downloaded (fail closed).
// Pinned to revision 614241f6 of intfloat/multilingual-e5-small (LFS oids from the Hub API).
pub const FILES: [Pin; 3] = [
    Pin {
        name: "config.json",
        sha256: "69137736cab8b8903a07fe8afaafdda25aac55415a12a55d1bffa9f581abf959",
    },
    Pin {
        name: "tokenizer.json",
        sha256: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    },
    Pin {
        name: "model.safetensors",
        sha256: "1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477",
    },
];

/// Files are renamed into place only after their digest matched, so presence means verified.
pub fn is_downloaded(dir: &Path) -> bool {
    FILES.iter().all(|f| dir.join(f.name).is_file())
}

pub async fn download(dir: &Path, progress: impl FnMut(u64, u64)) -> Result<()> {
    fetch(dir, BASE_URL, &FILES, progress).await
}

async fn fetch(
    dir: &Path,
    base: &str,
    pins: &[Pin],
    mut progress: impl FnMut(u64, u64),
) -> Result<()> {
    if pins.iter().any(|p| p.sha256.is_empty()) {
        return Err(Error::Download);
    }
    fs::create_dir_all(dir)?;
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|_| Error::Download)?;
    let mut done = 0;
    for pin in pins {
        let target = dir.join(pin.name);
        if target.is_file() {
            continue;
        }
        let response = client
            .get(format!("{base}/{}", pin.name))
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|_| Error::Download)?;
        let part = dir.join(format!("{}.part", pin.name));
        let mut file = fs::File::create(&part)?;
        let mut hash = Sha256::new();
        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|_| Error::Download)?;
            hash.update(&chunk);
            file.write_all(&chunk)?;
            done += chunk.len() as u64;
            progress(done, BYTES_TOTAL.max(done));
        }
        file.sync_all()?;
        if !format!("{:x}", hash.finalize()).eq_ignore_ascii_case(pin.sha256) {
            let _ = fs::remove_file(&part);
            return Err(Error::Download);
        }
        fs::rename(&part, &target)?;
    }
    Ok(())
}

pub struct E5 {
    tokenizer: Tokenizer,
    model: XLMRobertaModel,
    device: Device,
}

impl E5 {
    pub fn load(dir: &Path) -> Result<Self> {
        let bad = |_| Error::Model;
        let config: Config =
            serde_json::from_slice(&fs::read(dir.join("config.json"))?).map_err(bad)?;
        let mut tokenizer =
            Tokenizer::from_file(dir.join("tokenizer.json")).map_err(|_| Error::Model)?;
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: MAX_TOKENS,
                ..Default::default()
            }))
            .map_err(|_| Error::Model)?;
        tokenizer.with_padding(Some(PaddingParams {
            strategy: PaddingStrategy::BatchLongest,
            pad_id: config.pad_token_id,
            pad_token: "<pad>".into(),
            ..Default::default()
        }));
        let device = Device::Cpu;
        // SAFETY: the file was verified and renamed into place; nothing in Amber rewrites it in place.
        let weights = unsafe {
            VarBuilder::from_mmaped_safetensors(
                &[dir.join("model.safetensors")],
                DType::F32,
                &device,
            )
        }
        .map_err(|_| Error::Model)?;
        let model = XLMRobertaModel::new(&config, weights).map_err(|_| Error::Model)?;
        Ok(Self {
            tokenizer,
            model,
            device,
        })
    }

    fn run(&self, texts: &[String]) -> candle_core::Result<Vec<Vec<f32>>> {
        let encodings = self
            .tokenizer
            .encode_batch(texts.to_vec(), true)
            .map_err(|e| candle_core::Error::Msg(e.to_string()))?;
        let rows = encodings.len();
        let len = encodings.first().map_or(0, |e| e.get_ids().len());
        let ids: Vec<u32> = encodings
            .iter()
            .flat_map(|e| e.get_ids().to_vec())
            .collect();
        let mask: Vec<u32> = encodings
            .iter()
            .flat_map(|e| e.get_attention_mask().to_vec())
            .collect();
        let ids = Tensor::from_vec(ids, (rows, len), &self.device)?;
        let mask = Tensor::from_vec(mask, (rows, len), &self.device)?;
        let hidden = self
            .model
            .forward(&ids, &mask, &ids.zeros_like()?, None, None, None)?;
        pool(&hidden, &mask)
    }
}

/// Attention-masked mean over tokens, then L2 normalisation (the e5 recipe).
fn pool(hidden: &Tensor, mask: &Tensor) -> candle_core::Result<Vec<Vec<f32>>> {
    let mask = mask.to_dtype(DType::F32)?.unsqueeze(2)?;
    let sum = hidden.broadcast_mul(&mask)?.sum(1)?;
    let mean = sum.broadcast_div(&mask.sum(1)?)?;
    let mut rows = mean.to_vec2::<f32>()?;
    rows.iter_mut().for_each(|r| normalize(r));
    Ok(rows)
}

impl Embedder for E5 {
    fn embed(&self, texts: &[&str], kind: Kind) -> Result<Vec<Vec<f32>>> {
        let prefix = match kind {
            Kind::Query => "query: ",
            Kind::Passage => "passage: ",
        };
        let texts: Vec<String> = texts.iter().map(|t| format!("{prefix}{t}")).collect();
        if texts.is_empty() {
            return Ok(Vec::new());
        }
        self.run(&texts).map_err(|_| Error::Model)
    }
}

static SHARED: Mutex<Option<Arc<E5>>> = Mutex::new(None);

/// The loaded model, kept for the process so a query does not pay the load each time.
pub fn shared(dir: &Path) -> Result<Arc<E5>> {
    let mut slot = SHARED.lock().map_err(|_| Error::Model)?;
    if let Some(model) = &*slot {
        return Ok(model.clone());
    }
    if !is_downloaded(dir) {
        return Err(Error::Model);
    }
    let model = Arc::new(E5::load(dir)?);
    *slot = Some(model.clone());
    Ok(model)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::net::TcpListener;

    fn config() -> Config {
        serde_json::from_str(
            r#"{"hidden_size":8,"layer_norm_eps":1e-5,"attention_probs_dropout_prob":0.0,
            "hidden_dropout_prob":0.0,"num_attention_heads":2,"position_embedding_type":"absolute",
            "intermediate_size":16,"hidden_act":"gelu","num_hidden_layers":2,"vocab_size":20,
            "max_position_embeddings":32,"type_vocab_size":1,"pad_token_id":1}"#,
        )
        .unwrap()
    }

    #[test]
    fn xlm_roberta_graph_builds_and_pools_to_batch_by_hidden() {
        let device = Device::Cpu;
        let weights = VarBuilder::zeros(DType::F32, &device);
        let model = XLMRobertaModel::new(&config(), weights).unwrap();
        let ids = Tensor::from_vec(vec![0u32, 5, 6, 2, 0, 7, 1, 1], (2, 4), &device).unwrap();
        let mask = Tensor::from_vec(vec![1u32, 1, 1, 1, 1, 1, 0, 0], (2, 4), &device).unwrap();
        let hidden = model
            .forward(&ids, &mask, &ids.zeros_like().unwrap(), None, None, None)
            .unwrap();
        assert_eq!(hidden.dims(), &[2, 4, 8]);
        let pooled = pool(&hidden, &mask).unwrap();
        assert_eq!((pooled.len(), pooled[0].len()), (2, 8));
    }

    #[test]
    fn pool_averages_unmasked_tokens_and_normalises() {
        let device = Device::Cpu;
        // Two tokens of (3,0) and (0,4) average to (1.5,2); the masked third token is ignored.
        let hidden =
            Tensor::from_vec(vec![3f32, 0.0, 0.0, 4.0, 100.0, 100.0], (1, 3, 2), &device).unwrap();
        let mask = Tensor::from_vec(vec![1u32, 1, 0], (1, 3), &device).unwrap();
        let out = pool(&hidden, &mask).unwrap();
        assert!((out[0][0] - 0.6).abs() < 1e-6 && (out[0][1] - 0.8).abs() < 1e-6);
    }

    // One-shot HTTP server answering every request with `body`.
    fn serve(body: &'static [u8]) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut buf = [0; 1024];
                let _ = stream.read(&mut buf);
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(body);
            }
        });
        format!("http://{addr}")
    }

    fn sha(bytes: &[u8]) -> String {
        format!("{:x}", Sha256::digest(bytes))
    }

    #[tokio::test]
    async fn download_verifies_digest_and_reports_progress() {
        let base = serve(b"hello model");
        let good: &'static str = Box::leak(sha(b"hello model").into_boxed_str());
        let dir = tempfile::tempdir().unwrap();
        let mut seen = 0;
        let pins = [Pin {
            name: "a.bin",
            sha256: good,
        }];
        fetch(dir.path(), &base, &pins, |done, _| seen = done)
            .await
            .unwrap();
        assert_eq!(fs::read(dir.path().join("a.bin")).unwrap(), b"hello model");
        assert_eq!(seen, 11);

        let bad = tempfile::tempdir().unwrap();
        let pins = [Pin {
            name: "a.bin",
            sha256: "00",
        }];
        assert_eq!(
            fetch(bad.path(), &base, &pins, |_, _| ()).await,
            Err(Error::Download)
        );
        assert_eq!(
            fs::read_dir(bad.path()).unwrap().count(),
            0,
            "no partial file may remain"
        );
    }

    #[tokio::test]
    async fn download_refuses_unpinned_files_without_touching_the_network() {
        let dir = tempfile::tempdir().unwrap();
        let pins = [Pin {
            name: "a.bin",
            sha256: "",
        }];
        let result = fetch(dir.path(), "http://127.0.0.1:1", &pins, |_, _| ()).await;
        assert_eq!(result, Err(Error::Download));
    }

    #[test]
    fn missing_model_is_not_downloaded_and_does_not_load() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!is_downloaded(dir.path()));
        assert!(E5::load(dir.path()).is_err());
    }

    /// Needs the real files: `AMBER_E5_DIR=<dir with config.json, tokenizer.json, model.safetensors>`.
    #[test]
    #[ignore]
    fn real_model_ranks_a_translation_above_an_unrelated_text() {
        let dir = std::env::var("AMBER_E5_DIR").expect("set AMBER_E5_DIR");
        let model = E5::load(Path::new(&dir)).unwrap();
        let q = model.embed(&["как работает память"], Kind::Query).unwrap();
        let p = model
            .embed(
                &[
                    "Memory is strengthened by spaced repetition.",
                    "The bridge opened in 1932.",
                ],
                Kind::Passage,
            )
            .unwrap();
        assert_eq!(q[0].len(), 384);
        assert!(super::super::embed::dot(&q[0], &p[0]) > super::super::embed::dot(&q[0], &p[1]));
    }
}
