// BluetoothForge device-list parser benchmark helper by A.R.J.
// Reads bluetoothctl device-list text on stdin, prints JSON with the
// deduplicated device count (same 128 cap as core.js), total name length,
// and a MAC checksum. Used only to measure whether a Rust helper would
// beat the JavaScript parser; see docs/RUST_ASSESSMENT.md.
use std::collections::HashSet;
use std::io::Read;

fn is_mac(s: &str) -> bool {
    let parts: Vec<&str> = s.split(':').collect();
    parts.len() == 6
        && parts.iter().all(|p| p.len() == 2 && p.chars().all(|c| c.is_ascii_hexdigit()))
}

fn main() {
    let mut text = String::new();
    let _ = std::io::stdin().read_to_string(&mut text);
    let mut seen: HashSet<String> = HashSet::new();
    let mut name_len: usize = 0;
    let mut checksum: u64 = 0;
    for line in text.lines() {
        let Some(pos) = line.find("Device ") else { continue };
        let rest = &line[pos + 7..];
        let mut split = rest.splitn(2, char::is_whitespace);
        let Some(mac_raw) = split.next() else { continue };
        if !is_mac(mac_raw) {
            continue;
        }
        let mac = mac_raw.to_ascii_uppercase();
        if seen.contains(&mac) || seen.len() >= 128 {
            continue;
        }
        let name = split.next().unwrap_or("").trim();
        let name = if name.is_empty() { "Unknown device" } else { name };
        name_len += name.chars().take(80).count();
        for part in mac.split(':') {
            checksum += u64::from_str_radix(part, 16).unwrap_or(0);
        }
        seen.insert(mac);
    }
    println!(
        "{{\"devices\":{},\"nameLength\":{},\"macChecksum\":{}}}",
        seen.len(),
        name_len,
        checksum
    );
}
