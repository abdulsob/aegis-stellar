#![no_std]

use soroban_sdk::{contract, contractevent, contractimpl, contracttype, BytesN, Env};

/// One evidence record, keyed in persistent storage by its hash.
/// `verdict` and `method_version` are caller-defined codes; the registry
/// stores them verbatim and does not interpret them. `timestamp` is the
/// caller-supplied Unix time (seconds) of the verdict, stored verbatim.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Record {
    pub hash: BytesN<32>,
    pub verdict: u32,
    pub method_version: u32,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Hash(BytesN<32>),
}

/// Emitted on every successful `record` call. Topic: `recorded`, then the hash.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Recorded {
    #[topic]
    pub hash: BytesN<32>,
    pub verdict: u32,
    pub method_version: u32,
    pub timestamp: u64,
}

#[contract]
pub struct AegisEvidence;

#[contractimpl]
impl AegisEvidence {
    /// Store (or overwrite) the record for `hash` and emit a `Recorded` event.
    pub fn record(env: Env, hash: BytesN<32>, verdict: u32, method_version: u32, timestamp: u64) {
        let record = Record {
            hash: hash.clone(),
            verdict,
            method_version,
            timestamp,
        };
        let key = DataKey::Hash(hash.clone());
        env.storage().persistent().set(&key, &record);
        // Keep evidence alive: extend to ~1M ledgers (~58 days at 5s/ledger)
        // whenever remaining TTL drops below ~500k ledgers.
        env.storage()
            .persistent()
            .extend_ttl(&key, 500_000, 1_000_000);
        Recorded {
            hash,
            verdict,
            method_version,
            timestamp,
        }
        .publish(&env);
    }

    /// Return the record stored for `hash`, or `None` if never recorded.
    pub fn get(env: Env, hash: BytesN<32>) -> Option<Record> {
        env.storage().persistent().get(&DataKey::Hash(hash))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Events as _, Event as _};

    #[test]
    fn record_then_get_roundtrip_and_event() {
        let env = Env::default();
        let contract_id = env.register(AegisEvidence, ());
        let client = AegisEvidenceClient::new(&env, &contract_id);
        let hash = BytesN::from_array(&env, &[7u8; 32]);

        assert_eq!(client.get(&hash), None);

        client.record(&hash, &1, &2, &1_767_000_000);

        assert_eq!(
            client.get(&hash),
            Some(Record {
                hash: hash.clone(),
                verdict: 1,
                method_version: 2,
                timestamp: 1_767_000_000,
            })
        );
        assert_eq!(
            env.events().all(),
            [Recorded {
                hash,
                verdict: 1,
                method_version: 2,
                timestamp: 1_767_000_000,
            }
            .to_xdr(&env, &contract_id)]
        );
    }

    #[test]
    fn record_overwrites_previous_record() {
        let env = Env::default();
        let contract_id = env.register(AegisEvidence, ());
        let client = AegisEvidenceClient::new(&env, &contract_id);
        let hash = BytesN::from_array(&env, &[9u8; 32]);

        client.record(&hash, &1, &1, &100);
        client.record(&hash, &0, &2, &200);

        let got = client.get(&hash).expect("record exists");
        assert_eq!((got.verdict, got.method_version, got.timestamp), (0, 2, 200));
    }
}
