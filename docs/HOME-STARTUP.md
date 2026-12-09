# Home startup source checkpoint

Studio opens the orange Home screen. Say Ahh! makes one finite Controller request to open the gripper to 150 motor degrees. After verified opening and cleanup, a number-only ten-second popup allows tool placement, closes automatically, and the display syncs to fresh measured feedback. There is no automatic closing command.

Say Cheese! appears next. It checks advancing fresh camera frames and browser image decoding in memory. After that passes, Let's Go! opens the physical setup checklist. Successful completion enters Manual. Manual and Controller repair remain available from Home. Changed arm connections, Stop and camera loss invalidate the corresponding setup facts. No model calls are required.

The desktop backend supplies its own data directory and Controller client. A fresh installation starts disconnected and unarmed; machine-specific qualification, credentials and movement history are not distributed with Studio. Camera service setup and the existing Controller qualification are still required for hardware use.

This December 8 source checkpoint preserves the working local Home flow and current reviewed Controller baseline. Local hardware opening/rest results are stored privately. It does not publish, rebuild or replace the existing 0.5.5 installer or release assets.

## Checkpoint verification

The official source passed 234 tests with zero failures; one Windows symlink fixture was skipped because the filesystem refused fixture creation. Checks include Home progression, opening failure/Stop/connection handling, native Home navigation, existing workspace and learning behavior, and fresh-data backend startup. The viewer build, all 168 curated component file hashes, all 49 Manual source inputs, and the public footprint check passed. No installer or new packaged hardware run is claimed by this source checkpoint.
