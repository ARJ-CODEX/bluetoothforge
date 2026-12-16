# Research Notes — BluetoothForge

Owner: A.R.J. Summary of the standards and platform behaviour the design follows. No external text or code was copied.

- **BlueZ `bluetoothctl`** is the supported command-line interface to the Linux Bluetooth stack. Non-interactive forms used here: `show`, `devices [Paired|Connected]`, `info <MAC>`, `--timeout <s> scan on`, `connect/disconnect/pair/trust/untrust/remove <MAC>`. Pairing confirmation is delegated to a pairing agent; a non-interactive caller cannot answer passkey prompts itself, so the Guide tells the user to confirm on the device or system agent.
- **`bluetoothctl` exit codes are unreliable**: failed operations (for example a refused connection) commonly print `Failed to ...` yet exit 0. BluetoothForge therefore decides success from output text and fails closed on missing confirmation.
- **rfkill** (util-linux) reports soft/hard block per radio; type names may contain spaces (`Wireless LAN`). Soft block is reversible in software; hard block (hardware switch/firmware) is not.
- **Battery level** is exposed per device only when the device supports the battery service and BlueZ has read it (`Battery Percentage: 0x55 (85)` in `info`); absence is normal and must not be filled in.
- **Device names are attacker-controlled** radio data: they can contain markup, ANSI escapes, and bidi controls. They are stripped of controls, length-capped, and HTML-escaped before display.
- **Safety pattern** (shared A.R.J template): exact preview + plain-language effect + single-use expiring confirmation token for every mutation; `execFile` argument arrays, never a shell; strict identifier validation before command construction; bounded time, output, and list sizes; cancellable long operations; child processes tracked and killed on quit; sandboxed renderer with `connect-src 'none'`; fail-closed honest states when tools or hardware are missing.
