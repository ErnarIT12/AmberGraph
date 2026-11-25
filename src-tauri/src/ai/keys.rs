use super::{Error, Result};
#[cfg(test)]
use std::{collections::HashMap, sync::Mutex};

const SERVICE: &str = "kz.amber.app";

/// Where API keys live. Keys never leave this trait except into an outgoing request header.
pub trait KeyStore: Send + Sync {
    fn get(&self, provider: &str) -> Result<Option<String>>;
    fn set(&self, provider: &str, key: &str) -> Result<()>;
    /// Deleting a missing key succeeds.
    fn delete(&self, provider: &str) -> Result<()>;
}

/// The operating system keychain (Keychain, Credential Manager, Secret Service).
pub struct Keychain;

fn entry(provider: &str) -> Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, provider).map_err(|_| Error::KeychainUnavailable)
}

impl KeyStore for Keychain {
    fn get(&self, provider: &str) -> Result<Option<String>> {
        match entry(provider)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(Error::KeychainUnavailable),
        }
    }

    fn set(&self, provider: &str, key: &str) -> Result<()> {
        entry(provider)?
            .set_password(key)
            .map_err(|_| Error::KeychainUnavailable)
    }

    fn delete(&self, provider: &str) -> Result<()> {
        match entry(provider)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err(Error::KeychainUnavailable),
        }
    }
}

/// In-memory store for tests (CI has no Secret Service). Never a runtime fallback.
#[cfg(test)]
#[derive(Default)]
pub struct MemoryKeys {
    keys: Mutex<HashMap<String, String>>,
    unavailable: bool,
}

#[cfg(test)]
impl MemoryKeys {
    pub fn unavailable() -> Self {
        Self {
            unavailable: true,
            ..Self::default()
        }
    }

    fn check(&self) -> Result<()> {
        if self.unavailable {
            Err(Error::KeychainUnavailable)
        } else {
            Ok(())
        }
    }
}

#[cfg(test)]
impl KeyStore for MemoryKeys {
    fn get(&self, provider: &str) -> Result<Option<String>> {
        self.check()?;
        Ok(self.keys.lock().unwrap().get(provider).cloned())
    }

    fn set(&self, provider: &str, key: &str) -> Result<()> {
        self.check()?;
        self.keys
            .lock()
            .unwrap()
            .insert(provider.to_owned(), key.to_owned());
        Ok(())
    }

    fn delete(&self, provider: &str) -> Result<()> {
        self.check()?;
        self.keys.lock().unwrap().remove(provider);
        Ok(())
    }
}

/// Trims and checks the shape only: printable ASCII without spaces, 8 to 512 characters.
pub fn clean_key(raw: &str) -> Result<String> {
    let key = raw.trim();
    if (8..=512).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_graphic()) {
        Ok(key.to_owned())
    } else {
        Err(Error::InvalidKeyFormat)
    }
}
