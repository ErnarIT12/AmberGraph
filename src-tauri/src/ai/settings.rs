use super::{registry, Error, Result};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, io::Write, path::Path};
use tempfile::NamedTempFile;

pub const FILE: &str = "ai.json";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Selection {
    pub provider: String,
    pub model: String,
}

/// Non-secret AI settings. Keys are never stored here.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub enabled: Vec<String>,
    /// Only local providers may have an entry.
    pub base_urls: BTreeMap<String, String>,
    pub default: Option<Selection>,
}

impl Settings {
    /// A missing or damaged file means defaults; the user can reconnect providers. Base URLs
    /// that `set_base_url` would refuse are dropped, so editing the file cannot redirect a
    /// provider.
    pub fn load(dir: &Path) -> Self {
        let mut settings: Self = fs::read(dir.join(FILE))
            .ok()
            .and_then(|data| serde_json::from_slice(&data).ok())
            .unwrap_or_default();
        settings.base_urls.retain(|id, url| {
            let provider = registry::find(id);
            match provider.and_then(|p| registry::validate_base_url(p, url)) {
                Some(valid) => {
                    *url = valid;
                    true
                }
                None => {
                    // The id comes from the file, so only a known one is named; never the URL.
                    let name = provider.map_or("an unknown provider", |p| p.id);
                    eprintln!("{FILE}: ignored the base URL for {name}: not allowed");
                    false
                }
            }
        });
        settings
    }

    pub fn save(&self, dir: &Path) -> Result<()> {
        fs::create_dir_all(dir).map_err(|_| Error::Io)?;
        let data = serde_json::to_vec_pretty(self).map_err(|_| Error::Io)?;
        let mut temp = NamedTempFile::new_in(dir).map_err(|_| Error::Io)?;
        temp.write_all(&data).map_err(|_| Error::Io)?;
        temp.as_file().sync_all().map_err(|_| Error::Io)?;
        temp.persist(dir.join(FILE)).map_err(|_| Error::Io)?;
        Ok(())
    }

    pub fn is_enabled(&self, provider: &str) -> bool {
        self.enabled.iter().any(|p| p == provider)
    }

    pub fn set_enabled(&mut self, provider: &str, on: bool) {
        self.enabled.retain(|p| p != provider);
        if on {
            self.enabled.push(provider.to_owned());
        }
    }
}
