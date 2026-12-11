//! Reads an address's ME ID from the ME Hub DID module (ARCHITECTURE §5.3).
//! Checked against me-hub v2.0.20 and wasmd v0.43.0.

use cosmwasm_schema::serde::Deserialize;
use cosmwasm_std::{
    from_json, to_json_vec, Binary, ContractResult, Empty, QuerierWrapper, QueryRequest,
    SystemResult,
};

use crate::error::ContractError;

pub const DID_QUERY_PATH: &str = "/metaearth.did.Query/Did";

/// What a contract receives for an address with no ME ID: the did module's ErrDidNotFound
/// (code 111), after wasmd redacts query errors to "codespace: <module>, code: <n>".
const DID_NOT_FOUND: &str = "codespace: did, code: 111";

#[derive(Debug, PartialEq)]
pub struct DidRecord {
    pub did: String,
    pub active: bool,
    pub kyc_level: u8,
}

/// `Ok(None)` means the address has no ME ID. Any other failure is an error, so callers fail
/// closed instead of mistaking an outage for "no ME ID".
pub fn query_did(
    querier: &QuerierWrapper,
    address: &str,
) -> Result<Option<DidRecord>, ContractError> {
    let request: QueryRequest<Empty> = QueryRequest::Stargate {
        path: DID_QUERY_PATH.to_string(),
        data: Binary::from(encode_request(address)),
    };
    match querier.raw_query(&to_json_vec(&request)?) {
        SystemResult::Ok(ContractResult::Ok(data)) => parse_response(&data).map(Some),
        SystemResult::Ok(ContractResult::Err(msg)) if msg.contains(DID_NOT_FOUND) => Ok(None),
        SystemResult::Ok(ContractResult::Err(msg)) => Err(unavailable(msg)),
        SystemResult::Err(err) => Err(unavailable(err.to_string())),
    }
}

/// Protobuf `QueryDid { string address = 1; }`: tag 0x0a, varint length, bytes.
pub fn encode_request(address: &str) -> Vec<u8> {
    let mut out = vec![0x0a];
    let mut len = address.len();
    while len >= 0x80 {
        out.push((len as u8 & 0x7f) | 0x80);
        len >>= 7;
    }
    out.push(len as u8);
    out.extend_from_slice(address.as_bytes());
    out
}

// wasmd's AcceptListStargateQuerier re-encodes the response as Cosmos proto-JSON: original
// field names, enums as their names. Unknown fields are ignored on purpose.
#[derive(Deserialize)]
#[serde(crate = "cosmwasm_schema::serde")]
struct QueryDidResponse {
    info: DidInfo,
}

#[derive(Deserialize)]
#[serde(crate = "cosmwasm_schema::serde")]
struct DidInfo {
    did: String,
    #[serde(default)]
    status: Option<String>,
    #[serde(rename = "kycLevel", default)]
    kyc_level: Option<String>,
}

pub fn parse_response(data: &[u8]) -> Result<DidRecord, ContractError> {
    let response: QueryDidResponse =
        from_json(data).map_err(|e| unavailable(format!("unreadable DID response: {e}")))?;
    let info = response.info;
    // proto3 leaves out fields at their zero value: INACTIVE and KYC_LEVEL_NONE.
    let active = match info.status.as_deref().map(str::trim) {
        None | Some("DID_STATUS_INACTIVE") => false,
        Some("DID_STATUS_ACTIVE") => true,
        Some(other) => return Err(unavailable(format!("unknown DID status {other}"))),
    };
    let kyc_level = match info.kyc_level.as_deref().map(str::trim) {
        None | Some("KYC_LEVEL_NONE") => 0,
        Some("KYC_LEVEL_ONE") => 1,
        Some("KYC_LEVEL_TWO") => 2,
        Some("KYC_LEVEL_THREE") => 3,
        Some("KYC_LEVEL_FOUR") => 4,
        Some("KYC_LEVEL_FIVE") => 5,
        Some(other) => return Err(unavailable(format!("unknown kyc level {other}"))),
    };
    Ok(DidRecord {
        did: info.did,
        active,
        kyc_level,
    })
}

fn unavailable(reason: String) -> ContractError {
    ContractError::IdentityUnavailable { reason }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_is_the_protobuf_encoding_of_the_address() {
        assert_eq!(encode_request("me1abc"), b"\x0a\x06me1abc".to_vec());
        // Lengths of 128 or more take two varint bytes.
        let long = "a".repeat(130);
        assert_eq!(encode_request(&long)[..3], [0x0a, 0x82, 0x01]);
    }

    #[test]
    fn parses_the_chain_response() {
        // Shape of /metaearth/did/did on ME Hub testnet for a kycLevel 2 account.
        let json = br#"{"info":{"did":"2612094168838","address":"me13afz","pubkey":"{}",
            "status":"DID_STATUS_ACTIVE","regionId":"me_earth","kycLevel":"KYC_LEVEL_TWO",
            "sub_account":""}}"#;
        assert_eq!(
            parse_response(json).unwrap(),
            DidRecord {
                did: "2612094168838".to_string(),
                active: true,
                kyc_level: 2
            }
        );
    }

    #[test]
    fn missing_enums_are_their_zero_values() {
        let json = br#"{"info":{"did":"7"}}"#;
        let record = parse_response(json).unwrap();
        assert!(!record.active);
        assert_eq!(record.kyc_level, 0);
    }

    #[test]
    fn unknown_values_fail_closed() {
        for json in [
            br#"{"info":{"did":"7","status":"DID_STATUS_SUSPENDED"}}"#.as_slice(),
            br#"{"info":{"did":"7","status":"DID_STATUS_ACTIVE","kycLevel":"KYC_LEVEL_SIX"}}"#,
            br#"{"info":{"did":"7","status":1}}"#,
            br#"not json"#,
        ] {
            assert!(matches!(
                parse_response(json),
                Err(ContractError::IdentityUnavailable { .. })
            ));
        }
    }
}
