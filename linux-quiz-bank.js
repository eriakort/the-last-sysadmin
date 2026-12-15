(function (global) {
  'use strict';

  const DOMAINS = [
    { id: '1.0 Filesystems, Permissions & Links', label: 'Filesystems, Permissions & Links' },
    { id: '2.0 Users, Groups, Sudo & Systemd', label: 'Users, Groups, Sudo & Systemd' },
    { id: '3.0 Storage, LVM, Mounts & Boot', label: 'Storage, LVM, Mounts & Boot' },
    { id: '4.0 Processes, Performance & Scheduling', label: 'Processes, Performance & Scheduling' },
    { id: '5.0 Networking, DNS, SSH & Firewalls', label: 'Networking, DNS, SSH & Firewalls' },
    { id: '6.0 Shell Scripting, Text, Packages & Security', label: 'Shell Scripting, Text, Packages & Security' }
  ];

  const QUESTIONS = [
    // =========================================================================
    // 1.0 Filesystems, Permissions & Links (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-001',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'chmod',
      difficulty: 'core',
      q: 'You create a shared team directory `/srv/projects` and want new files created inside it by any member of `devs` to inherit the `devs` group automatically. Which permission mode should you apply?',
      options: [
        'chmod 4775 /srv/projects',
        'chmod 2775 /srv/projects',
        'chmod 1775 /srv/projects',
        'chmod 0777 /srv/projects'
      ],
      answer: 1,
      because: 'Setting SGID (`2`) on a directory forces newly created files and subdirectories inside it to inherit the directory’s group owner instead of the creator’s primary group.'
    },
    {
      id: 'q-lnx-002',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'chmod +t',
      difficulty: 'core',
      q: 'Inspect the permissions on `/var/spool/drops`. Why is the sticky bit (`1777`) used on shared drop directories like `/tmp`?',
      code: 'drwxrwxrwt 12 root root 4096 Apr 18 09:10 /var/spool/drops',
      options: [
        'It allows any user to overwrite files owned by root.',
        'It prevents users from deleting or renaming files they do not own, unless they own the directory or are root.',
        'It automatically compresses files older than 24 hours.',
        'It forces every executable inside the directory to run as root.'
      ],
      answer: 1,
      because: 'With the sticky bit (`t` in the others execute slot, octal `1000`) set on a directory, users with write access can only unlink or rename files they own themselves (or if they own the directory or are root).'
    },
    {
      id: 'q-lnx-003',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Show Output',
      command: 'ls -l',
      difficulty: 'exam',
      q: 'An executable binary shows `-rwSr--r--` in `ls -l`. What does the uppercase `S` in the user execute position mean?',
      code: '-rwSr--r-- 1 root ops 28416 Apr 18 10:02 /usr/local/bin/auditctl-helper',
      options: [
        'SUID is set, AND the owner has execute permission.',
        'SUID is set, but the owner execute (`x`) bit is missing, so it cannot be executed by the owner.',
        'SELinux has confined the binary with a sandbox policy.',
        'The file is an immutable sparse file managed by systemd.'
      ],
      answer: 1,
      because: 'In `ls -l`, lowercase `s` indicates SUID/SGID with the underlying `x` bit enabled, whereas uppercase `S` means the special bit is set while execute (`x`) is unset.'
    },
    {
      id: 'q-lnx-004',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'umask',
      difficulty: 'exam',
      q: 'A user’s `umask` is `0027`. What default permissions are assigned when the user creates a new regular file with `touch report.txt` and a new directory with `mkdir logs`?',
      options: [
        'report.txt: 0640 (-rw-r-----), logs: 0750 (drwxr-x---)',
        'report.txt: 0644 (-rw-r--r--), logs: 0755 (drwxr-xr-x)',
        'report.txt: 0750 (-rwxr-x---), logs: 0750 (drwxr-x---)',
        'report.txt: 0600 (-rw-------), logs: 0700 (drwx------)'
      ],
      answer: 0,
      because: 'Regular files start from base `0666` (no execute bit) minus `0027` -> `0640`; directories start from `0777` minus `0027` -> `0750`.'
    },
    {
      id: 'q-lnx-005',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'ACLs',
      command: 'setfacl',
      difficulty: 'exam',
      q: 'You need to grant user `alice` read/write access to `/srv/app/config.yml` without changing the file’s owning user or primary group. Which command sets this POSIX ACL?',
      options: [
        'setfacl -m u:alice:rw /srv/app/config.yml',
        'chmod +acl u:alice=rw /srv/app/config.yml',
        'chown :alice /srv/app/config.yml',
        'getfacl -s u:alice:rw /srv/app/config.yml'
      ],
      answer: 0,
      because: '`setfacl -m u:alice:rw <file>` modifies (`-m`) the file’s POSIX ACL to add user `alice` with `rw` permissions while preserving existing ownership.'
    },
    {
      id: 'q-lnx-006',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'ACLs',
      command: 'getfacl',
      difficulty: 'exam',
      q: 'Examine the `getfacl` output below. What effective permissions does `alice` actually have on `secrets.env`?',
      code: '# file: secrets.env\n# owner: root\n# group: ops\nuser::rw-\nuser:alice:rw-          #effective:r--\ngroup::r--\nmask::r--\nother::---',
      options: [
        'Read and write (`rw-`) because her user entry specifies `rw-`.',
        'Read-only (`r--`) because the ACL `mask::r--` caps named users and groups.',
        'No access (`---`) because `other` is `---`.',
        'Execute-only (`--x`) because root owns the file.'
      ],
      answer: 1,
      because: 'The POSIX ACL `mask` defines the maximum effective permissions allowed for named users, the owning group, and named groups. With `mask::r--`, `alice` is capped at read-only.'
    },
    {
      id: 'q-lnx-007',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Links',
      command: 'ln',
      difficulty: 'core',
      q: 'You create a hard link `ln /data/a.log /data/b.log` on `/dev/vdb1` and then delete `/data/a.log`. What happens to `/data/b.log`?',
      options: [
        '/data/b.log becomes a broken link and cannot be read.',
        '/data/b.log remains completely intact because its directory entry still references the same inode.',
        '/data/b.log is truncated to 0 bytes automatically.',
        '/data/b.log is converted into a symbolic link pointing to `/data/a.log`.'
      ],
      answer: 1,
      because: 'Hard links point directly to the same inode on the filesystem. Deleting one filename only decrements the inode’s link count; data persists until the link count reaches 0 and no process holds the file open.'
    },
    {
      id: 'q-lnx-008',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Links',
      command: 'ln -s',
      difficulty: 'core',
      q: 'Why does attempting `ln /var/log/messages /tmp/messages.hard` fail with `Invalid cross-device link` (`EXDEV`) when `/var/log` and `/tmp` are separate mounts?',
      options: [
        'Hard links cannot cross filesystem mount boundaries because inode numbers are unique only per filesystem.',
        'Hard links are prohibited on files larger than 4 MiB.',
        'Only root can create symbolic links in `/tmp`.',
        'The source file must have mode `0777` before hard-linking.'
      ],
      answer: 0,
      because: 'An inode number only exists within a single filesystem, so hard links cannot span different mounts. Use a symbolic link (`ln -s`) when linking across filesystems or linking directories.'
    },
    {
      id: 'q-lnx-009',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Show Output',
      command: 'stat',
      difficulty: 'exam',
      q: 'Look at the `stat` output for `/etc/nginx/nginx.conf`. Which timestamp updates when you run `chmod 640 /etc/nginx/nginx.conf` without editing the file contents?',
      code: '  File: /etc/nginx/nginx.conf\n  Size: 1420      Blocks: 8   IO Block: 4096   regular file\nAccess: 2026-04-18 08:12:00\nModify: 2026-04-10 14:22:11\nChange: 2026-04-10 14:22:11',
      options: [
        'Only `Access` (atime) updates.',
        'Only `Modify` (mtime) updates.',
        '`Change` (ctime) updates because inode metadata (permissions) changed, while `Modify` (mtime) stays the same.',
        'None of the timestamps change unless the file is reopened for writing.'
      ],
      answer: 2,
      because: '`mtime` (Modify) tracks changes to file content, while `ctime` (Change) tracks changes to inode metadata such as permissions, ownership, or link count.'
    },
    {
      id: 'q-lnx-010',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Troubleshooting',
      command: 'find',
      difficulty: 'exam',
      q: 'You want to locate all regular files in `/var/www` modified more than 30 days ago and delete them safely without crossing into other mounted filesystems. Which `find` command is correct?',
      options: [
        'find /var/www -xdev -type f -mtime +30 -delete',
        'find /var/www -type d -mtime -30 -exec rm {} +',
        'find /var/www -maxdepth 0 -ctime 30 -delete',
        'find /var/www -links +30 -type f -rm'
      ],
      answer: 0,
      because: '`-xdev` prevents descending into other mounted filesystems, `-type f` restricts to regular files, `-mtime +30` matches files older than 30×24h, and `-delete` removes matched entries safely.'
    },
    {
      id: 'q-lnx-011',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'chmod -R',
      difficulty: 'exam',
      q: 'You need to make all subdirectories under `/srv/docs` traversable (`x`) while adding read+execute only to directories and existing executables, without adding `x` to plain text files. Which `chmod` flag accomplishes this?',
      options: [
        'chmod -R a+rX /srv/docs',
        'chmod -R a+rx /srv/docs',
        'chmod -R 755 /srv/docs',
        'chmod -R u+s /srv/docs'
      ],
      answer: 0,
      because: 'Uppercase `X` adds execute permission only if the target is a directory or already has at least one execute bit set, avoiding accidentally marking text or config files executable.'
    },
    {
      id: 'q-lnx-012',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Security',
      command: 'chattr',
      difficulty: 'exam',
      q: 'Even as `root`, editing or removing `/etc/resolv.conf` fails with `Operation not permitted`. Checking `lsattr` shows `----i---------e-------`. How do you clear the flag so root can edit the file?',
      options: [
        'sudo chattr -i /etc/resolv.conf',
        'sudo chmod 777 /etc/resolv.conf',
        'sudo setfacl -b /etc/resolv.conf',
        'sudo chown root:root /etc/resolv.conf'
      ],
      answer: 0,
      because: 'The ext-family `i` (immutable) attribute prevents modifying, renaming, or unlinking a file even by root until removed with `chattr -i`.'
    },
    {
      id: 'q-lnx-013',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'chmod',
      difficulty: 'core',
      q: 'What permission does a user need on a *directory* `/srv/inbox` to list filenames with `ls` (without necessarily reading file contents), versus entering it with `cd`?',
      options: [
        '`r` (read) lists filenames; `x` (execute/search) allows `cd` and traversing to known entries.',
        '`x` lists filenames; `w` allows `cd`.',
        '`w` lists filenames; `r` allows `cd`.',
        'Both `r` and `w` are required to run `cd`.'
      ],
      answer: 0,
      because: 'On directories, `r` lets you read directory entries (`ls`), `w` lets you create/delete/rename entries (when combined with `x`), and `x` is the search/traverse bit needed to `cd` or access inodes inside.'
    },
    {
      id: 'q-lnx-014',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'CLI Syntax',
      command: 'chown',
      difficulty: 'core',
      q: 'Which command recursively changes the owner to `www-data` and group to `ops` on `/var/www/app` and everything inside it?',
      options: [
        'chown -R www-data:ops /var/www/app',
        'chown -r ops:www-data /var/www/app',
        'chgrp -R www-data:ops /var/www/app',
        'usermod -R www-data:ops /var/www/app'
      ],
      answer: 0,
      because: '`chown -R user:group <path>` uses uppercase `-R` for recursion and `user:group` syntax.'
    },
    {
      id: 'q-lnx-015',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Security',
      command: 'find / -perm',
      difficulty: 'exam',
      q: 'During a security audit, you want to locate all files on the system that have the SUID bit set. Which `find` expression finds any file with SUID enabled regardless of other permission bits?',
      options: [
        'find / -xdev -perm -4000 -type f',
        'find / -xdev -perm 4000 -type f',
        'find / -xdev -perm -1000 -type f',
        'find / -xdev -user root -type f'
      ],
      answer: 0,
      because: '`-perm -4000` matches any file where the SUID bit (`04000`) is set regardless of other rwx bits, whereas exact `-perm 4000` matches only `---S------`.'
    },
    {
      id: 'q-lnx-016',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Links',
      command: 'readlink',
      difficulty: 'core',
      q: 'What does `readlink -f /usr/bin/python3` display?',
      options: [
        'The fully resolved canonical target path, following every chained symbolic link.',
        'Only the first hop of a symbolic link without checking if the target exists.',
        'The total number of hard links pointing to `/usr/bin/python3`.',
        'The filesystem UUID where `/usr/bin/python3` is stored.'
      ],
      answer: 0,
      because: '`readlink -f` canonicalizes a path by recursively following every symbolic link in every path component until reaching the final target.'
    },
    {
      id: 'q-lnx-017',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'setfacl -d',
      difficulty: 'exam',
      q: 'You want every *future* file and subdirectory created under `/srv/shared` to automatically inherit read/write permissions for group `analysts`. Which command configures a default ACL?',
      options: [
        'setfacl -d -m g:analysts:rwX /srv/shared',
        'setfacl -m g:analysts:rwX /srv/shared',
        'chmod 2770 /srv/shared',
        'umask -d 002 /srv/shared'
      ],
      answer: 0,
      because: '`setfacl -d` sets the *default* ACL on a directory so newly created children inherit those ACL entries automatically.'
    },
    {
      id: 'q-lnx-018',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Troubleshooting',
      command: 'find',
      difficulty: 'exam',
      q: 'You run `find /etc -name "*.conf" -exec grep -l "PermitRootLogin" {} +`. Why is `+` preferred over `\\;` here?',
      options: [
        '`+` batches many matching filenames into a single `grep` invocation instead of spawning one `grep` process per file.',
        '`+` enables extended regular expressions in `grep`.',
        '`+` runs `grep` in parallel on every CPU core automatically.',
        '`\\;` skips hidden directories starting with `.`.'
      ],
      answer: 0,
      because: 'Terminating `-exec` with `+` works like `xargs`, passing as many pathnames as fit in one command invocation rather than forking once per match.'
    },
    {
      id: 'q-lnx-019',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'Permissions',
      command: 'getfacl',
      difficulty: 'core',
      q: 'In `ls -l`, a file permission string ends with a `+` sign (`-rw-r-----+`). What does that `+` signify?',
      options: [
        'Extended POSIX ACL entries exist on the file beyond standard user/group/other bits.',
        'The file is larger than 2 GiB.',
        'The file has been compressed at the filesystem level.',
        'SELinux enforcing mode is active on the file.'
      ],
      answer: 0,
      because: 'GNU `ls -l` appends `+` when a file or directory has extended Access Control Lists (`getfacl`), whereas `.` indicates an SELinux security context without ACLs.'
    },
    {
      id: 'q-lnx-020',
      domain: '1.0 Filesystems, Permissions & Links',
      topic: 'CLI Syntax',
      command: 'install',
      difficulty: 'exam',
      q: 'Which single command copies `app.service` to `/etc/systemd/system/app.service` while atomically setting owner `root`, group `root`, and mode `0644`?',
      options: [
        'install -o root -g root -m 0644 app.service /etc/systemd/system/app.service',
        'cp -m 0644 -o root app.service /etc/systemd/system/app.service',
        'mv -p 0644 app.service /etc/systemd/system/app.service',
        'rsync --chmod=0644 app.service /etc/systemd/system/app.service'
      ],
      answer: 0,
      because: 'The `install` utility copies files and sets ownership (`-o`, `-g`) and file mode (`-m`) in one step without leaving a window with permissive default modes.'
    },

    // =========================================================================
    // 2.0 Users, Groups, Sudo & Systemd (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-021',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: 'usermod -aG',
      difficulty: 'core',
      q: 'A colleague runs `sudo usermod -G docker alice` instead of `usermod -aG docker alice`. What unintended side effect occurs?',
      options: [
        '`alice` is removed from all other supplementary groups (such as `sudo` or `adm`) except `docker`.',
        '`alice`’s primary group is changed to `root`.',
        'The `docker` group is deleted and recreated.',
        '`alice`’s home directory is wiped.'
      ],
      answer: 0,
      because: '`usermod -G` without `-a` (append) replaces the user’s entire supplementary group list with only the groups specified.'
    },
    {
      id: 'q-lnx-022',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: '/etc/passwd',
      difficulty: 'core',
      q: 'Which login shell in `/etc/passwd` cleanly prevents interactive shell logins for a service account while still allowing the daemon to run under that UID?',
      options: [
        '/usr/sbin/nologin (or /sbin/nologin)',
        '/bin/bash -r',
        '/bin/dash',
        '/dev/null'
      ],
      answer: 0,
      because: '`/usr/sbin/nologin` (or `/sbin/nologin`) politely refuses interactive logins and exits non-zero, while system services launched by systemd do not require an interactive shell.'
    },
    {
      id: 'q-lnx-023',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Security',
      command: 'visudo',
      difficulty: 'exam',
      q: 'Why should sudo policy edits be made via `visudo -f /etc/sudoers.d/ops` rather than editing `/etc/sudoers` directly with `nano`?',
      options: [
        '`visudo` locks the file against concurrent edits and validates syntax before saving so a typo cannot lock out `sudo`.',
        '`visudo` automatically encrypts passwords inside `/etc/sudoers.d/`.',
        'The kernel ignores `/etc/sudoers` unless saved by `visudo`.',
        '`visudo` restarts `sshd` after every edit.'
      ],
      answer: 0,
      because: 'A syntax error in `/etc/sudoers` or `/etc/sudoers.d/*` breaks `sudo` for everyone; `visudo` parses and verifies syntax before committing changes.'
    },
    {
      id: 'q-lnx-024',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: 'chage',
      difficulty: 'exam',
      q: 'Inspect the `chage -l deploy` output below. Why can `deploy` no longer log in via password authentication?',
      code: 'Last password change                    : Jan 05, 2026\nPassword expires                        : Apr 05, 2026\nPassword inactive                       : Apr 12, 2026\nAccount expires                         : never',
      options: [
        'The password expired on Apr 05 and the account became inactive on Apr 12.',
        'The account UID is lower than 1000.',
        'The user’s home directory has mode `0700`.',
        'The account itself expired on Jan 05, 2026.'
      ],
      answer: 0,
      because: 'Both `Password expires` and the `Password inactive` grace window (Apr 12) have passed, so PAM locks password authentication until reset with `passwd` or `chage`.'
    },
    {
      id: 'q-lnx-025',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Show Output',
      command: '/etc/shadow',
      difficulty: 'exam',
      q: 'In `/etc/shadow`, user `jdoe` has `!!` or `*` in the second colon-delimited field (`jdoe:!$6$...:`). What does a leading `!` in the password hash indicate?',
      options: [
        'Password login for the account is locked, while SSH key logins remain possible unless the account itself is expired.',
        'The user is forced to use `sudo` on every command.',
        'The hash uses SHA-512 with hardware acceleration.',
        'The user has an empty password and can log in without credentials.'
      ],
      answer: 0,
      because: 'Prefixing the password field in `/etc/shadow` with `!` (via `usermod -L` or `passwd -l`) locks password authentication while SSH public-key authentication may still succeed unless `chage -E 0` or `nologin` is set.'
    },
    {
      id: 'q-lnx-026',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemctl mask',
      difficulty: 'exam',
      q: 'What is the difference between `systemctl disable cups.service` and `systemctl mask cups.service`?',
      options: [
        '`disable` removes auto-start symlinks (manual or socket/dependency activation can still start it), whereas `mask` symlinks the unit to `/dev/null` so nothing can start it.',
        '`disable` uninstalls the RPM/DEB package, whereas `mask` only pauses the process.',
        '`mask` runs the service inside a network namespace.',
        'They are identical aliases in systemd.'
      ],
      answer: 0,
      because: '`disable` stops boot-time activation via `.wants` symlinks, while `mask` links the unit file to `/dev/null`, blocking manual starts and dependency activation alike.'
    },
    {
      id: 'q-lnx-027',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemctl daemon-reload',
      difficulty: 'core',
      q: 'You edit `/etc/systemd/system/worker.service` or add a drop-in via `systemctl edit worker.service` manually on disk. Which command makes systemd re-read the updated unit file?',
      options: [
        'sudo systemctl daemon-reload',
        'sudo systemctl reset-failed',
        'sudo systemctl preset worker.service',
        'sudo sysctl -p'
      ],
      answer: 0,
      because: 'systemd caches unit definitions in memory; running `systemctl daemon-reload` reloads unit files and regenerates dependencies before restarting the service.'
    },
    {
      id: 'q-lnx-028',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemctl edit',
      difficulty: 'exam',
      q: 'Why is `systemctl edit nginx.service` preferred over directly editing `/lib/systemd/system/nginx.service`?',
      options: [
        'It creates an override drop-in under `/etc/systemd/system/nginx.service.d/override.conf` that survives package upgrades.',
        'It compiles the unit file into binary machine code for faster boot.',
        'It avoids requiring root privileges.',
        'It automatically commits changes into `/etc/fstab`.'
      ],
      answer: 0,
      because: 'Vendor unit files in `/lib/systemd/system` or `/usr/lib/systemd/system` are overwritten on package updates. Override drop-ins in `/etc/systemd/system/*.d/` persist safely.'
    },
    {
      id: 'q-lnx-029',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Logging',
      command: 'journalctl',
      difficulty: 'core',
      q: 'Which `journalctl` command displays only error-level (`err`) or higher severity logs for `nginx.service` since the current boot?',
      options: [
        'journalctl -u nginx -b -p err',
        'journalctl -f nginx --level=0',
        'journalctl -k -u nginx --tail',
        'journalctl --disk-usage nginx'
      ],
      answer: 0,
      because: '`-u nginx` filters by unit, `-b` limits to the current boot, and `-p err` shows priority `err` (3) and more critical (`crit`, `alert`, `emerg`).'
    },
    {
      id: 'q-lnx-030',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemctl',
      difficulty: 'exam',
      q: 'A unit fails during startup and enters `failed` state. After fixing the typo in its config, you still see `status: failed` in `systemctl --failed` until restarting, or want to clear stale failed flags. Which command clears failed unit states?',
      options: [
        'systemctl reset-failed',
        'systemctl flush-units',
        'systemctl clean --what=state',
        'journalctl --rotate'
      ],
      answer: 0,
      because: '`systemctl reset-failed [unit]` resets the failed state of units that previously crashed or exceeded start-limit counters.'
    },
    {
      id: 'q-lnx-031',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemctl set-default',
      difficulty: 'core',
      q: 'On a headless production server currently booting to `graphical.target`, which command switches the default boot target to non-graphical multi-user mode?',
      options: [
        'sudo systemctl set-default multi-user.target',
        'sudo systemctl isolate rescue.target',
        'sudo systemctl enable graphical.target',
        'sudo telinit -s 3'
      ],
      answer: 0,
      because: '`systemctl set-default multi-user.target` updates the `/etc/systemd/system/default.target` symlink for future boots (`isolate` changes only the current session).'
    },
    {
      id: 'q-lnx-032',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemd.timer',
      difficulty: 'exam',
      q: 'You create `/etc/systemd/system/db-backup.timer` with `OnCalendar=daily` and `Persistent=true`. What does `Persistent=true` guarantee?',
      options: [
        'If the system was powered off when a scheduled run was missed, the timer triggers immediately upon next boot.',
        'The backup runs in an endless `while` loop.',
        'The timer ignores `/etc/systemd/system/db-backup.service` exit codes.',
        'Logs are stored only in volatile RAM (`/run/log/journal`).'
      ],
      answer: 0,
      because: 'With `Persistent=true`, systemd records the last trigger timestamp on disk and catches up a missed run once the machine boots.'
    },
    {
      id: 'q-lnx-033',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Logging',
      command: 'journalctl',
      difficulty: 'exam',
      q: 'Why does `journalctl --list-boots` show only the current boot after a reboot on a freshly provisioned server?',
      options: [
        '`/var/log/journal` does not exist and `Storage=auto` in `/etc/systemd/journald.conf` keeps logs only in volatile `/run/log/journal`.',
        '`rsyslog` deletes journal files on shutdown.',
        'The Linux kernel clears `/var/log` at every boot.',
        'Only `root` boots are recorded by default.'
      ],
      answer: 0,
      because: 'When `Storage=auto` (the default on many distros), `systemd-journald` writes persistently only if `/var/log/journal` exists (or `Storage=persistent` is set).'
    },
    {
      id: 'q-lnx-034',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: 'gpasswd',
      difficulty: 'core',
      q: 'Which command removes user `jmorrow` from the `sudo` group cleanly without deleting the user account or altering other groups?',
      options: [
        'sudo gpasswd -d jmorrow sudo',
        'sudo userdel -G sudo jmorrow',
        'sudo groupdel sudo jmorrow',
        'sudo chgrp -d jmorrow sudo'
      ],
      answer: 0,
      because: '`gpasswd -d <user> <group>` deletes a user from a single supplementary group cleanly without touching other group memberships or user files.'
    },
    {
      id: 'q-lnx-035',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Security',
      command: 'sudo -l',
      difficulty: 'core',
      q: 'When logged in as an operations user, which command lists the exact commands and target users you are permitted (or forbidden) to run via `sudo`?',
      options: [
        'sudo -l',
        'sudo -k',
        'groups --sudo',
        'id -s'
      ],
      answer: 0,
      because: '`sudo -l` queries the sudoers security policy and prints the allowed and disallowed commands for the invoking user.'
    },
    {
      id: 'q-lnx-036',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Systemd',
      command: 'systemd-analyze',
      difficulty: 'exam',
      q: 'A server takes over two minutes to finish booting. Which command shows the startup duration of every systemd unit sorted slowest-first?',
      options: [
        'systemd-analyze blame',
        'systemctl status --boot',
        'dmesg --boot-timing',
        'journalctl --blame'
      ],
      answer: 0,
      because: '`systemd-analyze blame` prints all running units ordered by the time each took to initialize during boot (`critical-chain` shows the blocking dependency path).'
    },
    {
      id: 'q-lnx-037',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Show Output',
      command: 'systemctl status',
      difficulty: 'exam',
      q: 'Examine the `systemctl status api.service` snippet below. What does `Active: active (exited)` indicate?',
      code: '● api.service - One-time API schema initializer\n   Loaded: loaded (/etc/systemd/system/api.service; enabled)\n   Active: active (exited) since Sat 2026-04-18 07:00:04 UTC',
      options: [
        'The unit has `Type=oneshot` with `RemainAfterExit=yes`; its initialization script succeeded and exited 0, and systemd still treats the unit as active.',
        'The API daemon crashed with segmentation fault.',
        'The unit is masked and disabled.',
        'The service is waiting for an inbound socket connection.'
      ],
      answer: 0,
      because: 'Oneshot units that finish with exit code 0 and configure `RemainAfterExit=yes` remain in `active (exited)` state so dependent services know initialization succeeded.'
    },
    {
      id: 'q-lnx-038',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: 'id',
      difficulty: 'core',
      q: 'You add your currently logged-in user `bob` to the `docker` group with `sudo usermod -aG docker bob`, yet running `docker ps` immediately afterward still gives `permission denied`. Why?',
      options: [
        'Group memberships are loaded at login; the existing shell session still carries the old credentials until re-login (or `newgrp docker`).',
        'You must reboot the Linux kernel for `/etc/group` changes.',
        '`docker` group permissions apply only over SSH.',
        '`usermod` only updates `/etc/gshadow`, not `/etc/group`.'
      ],
      answer: 0,
      because: 'A process inherits its supplementary GIDs at login/session start. Starting a new login session or running `newgrp docker` applies the new group immediately.'
    },
    {
      id: 'q-lnx-039',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Logging',
      command: 'journalctl --vacuum-size',
      difficulty: 'core',
      q: 'Persistent systemd journals have grown to 3.8 GiB in `/var/log/journal`. Which command safely trims archived journal files down to 500 MiB without breaking active logging?',
      options: [
        'sudo journalctl --vacuum-size=500M',
        'sudo rm -rf /var/log/journal/*',
        'sudo truncate -s 500M /var/log/journal',
        'sudo systemctl restart journalctl'
      ],
      answer: 0,
      because: '`journalctl --vacuum-size=500M` safely removes oldest archived journal segments until total disk usage falls below 500 MiB without corrupting active journal files.'
    },
    {
      id: 'q-lnx-040',
      domain: '2.0 Users, Groups, Sudo & Systemd',
      topic: 'Users & Groups',
      command: 'useradd',
      difficulty: 'exam',
      q: 'When provisioning a human user with `useradd -m -s /bin/bash newadmin`, from which template directory are starter dot-files (such as `.bashrc` and `.profile`) copied into `/home/newadmin`?',
      options: [
        '/etc/skel',
        '/etc/default/home',
        '/usr/share/user-template',
        '/var/lib/passwd'
      ],
      answer: 0,
      because: 'With `-m` (`--create-home`), `useradd` creates the home directory and populates it with files from `/etc/skel`.'
    },

    // =========================================================================
    // 3.0 Storage, LVM, Mounts & Boot (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-041',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Troubleshooting',
      command: 'lsof +L1',
      difficulty: 'exam',
      q: '`df -h` reports `/var` is 100% full (`19G / 19G`), yet `du -sh /var/*` totals only `3.1G`. What is the most common cause and which command locates it?',
      code: '$ df -h /var\n/dev/vda2   19G   19G    0 100% /var\n$ du -sh /var\n3.1G    /var',
      options: [
        'A running process still holds an open file descriptor to a large deleted file; find it with `lsof +L1 /var`.',
        'Inodes are exhausted; fix it by running `chmod -R 644 /var`.',
        'Swap memory overflowed into `/var`; inspect with `free -h`.',
        '`du` ignores files owned by `root`.'
      ],
      answer: 0,
      because: 'Unlinking a file removes its directory entry (so `du` no longer counts it), but the kernel does not free its disk blocks until the last open file descriptor is closed. `lsof +L1` reveals unlinked open files and their owning PIDs.'
    },
    {
      id: 'q-lnx-042',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Troubleshooting',
      command: 'df -i',
      difficulty: 'exam',
      q: 'An application fails with `No space left on device`, yet `df -h` shows `/srv` is only 18% full. What does `df -i` reveal?',
      code: '$ df -i /srv\nFilesystem     Inodes   IUsed   IFree IUse% Mounted on\n/dev/vdb1      524288  524288       0  100% /srv',
      options: [
        '100% of filesystem inodes are exhausted (for example, hundreds of thousands of tiny 0-byte or session files).',
        'The disk hardware has bad sectors.',
        'The mount is read-only due to an ext4 journal error.',
        'Disk quotas are blocking writes for UID 0.'
      ],
      answer: 0,
      because: 'Every file/directory/symlink consumes one inode. When `IUse%` hits `100%`, new files cannot be created even if plenty of data blocks remain free.'
    },
    {
      id: 'q-lnx-043',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Mounts',
      command: '/etc/fstab',
      difficulty: 'exam',
      q: 'Why is referencing partitions by `UUID=` in `/etc/fstab` strongly recommended over device names like `/dev/sdb1`?',
      options: [
        'Kernel disk enumeration (`/dev/sda`, `/dev/sdb`) can shift when storage controllers or LUNs change, whereas a filesystem UUID stays constant.',
        '`UUID=` enables automatic filesystem encryption.',
        '`/dev/sdb1` paths only work in single-user mode.',
        '`UUID=` doubles sequential disk read throughput.'
      ],
      answer: 0,
      because: 'Device nodes like `/dev/sdb1` depend on probe order and can rename across reboots or hardware changes; `UUID=` (checked via `blkid`) uniquely identifies the formatted filesystem.'
    },
    {
      id: 'q-lnx-044',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Mounts',
      command: 'mount -a',
      difficulty: 'core',
      q: 'You add a new line to `/etc/fstab` for a non-critical backup disk `/mnt/backups`. Which option prevents boot from dropping to emergency mode if the disk is absent, and how do you test `/etc/fstab` before rebooting?',
      options: [
        'Use `nofail` in the mount options and test immediately with `sudo mount -a` (or `findmnt --verify`).',
        'Use `ro,nosuid` and reboot immediately to test.',
        'Set field 6 (`fsck` pass) to `9` and run `fsck -f`.',
        'Use `noauto` so `mount -a` mounts it automatically at boot.'
      ],
      answer: 0,
      because: '`nofail` tells systemd not to fail boot if the device is missing, and running `mount -a` + `findmnt --verify` validates syntax and mount behavior before rebooting.'
    },
    {
      id: 'q-lnx-045',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'LVM',
      command: 'lvextend',
      difficulty: 'exam',
      q: 'Volume group `vg_data` already has 20 GiB of free space. You want to expand logical volume `/dev/vg_data/lv_app` by `+10G` AND grow its ext4/xfs filesystem online in a single command. Which command does both?',
      options: [
        'sudo lvextend -r -L +10G /dev/vg_data/lv_app',
        'sudo lvextend -L 10G /dev/vg_data/lv_app',
        'sudo vgextend -r +10G /dev/vg_data/lv_app',
        'sudo resize2fs +10G /dev/vg_data/lv_app'
      ],
      answer: 0,
      because: '`-L +10G` adds 10 GiB (whereas `-L 10G` sets total size to 10 GiB) and `-r` (`--resizefs`) invokes `fsadm` to resize the underlying ext4 or XFS filesystem automatically.'
    },
    {
      id: 'q-lnx-046',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'LVM',
      command: 'xfs_growfs',
      difficulty: 'exam',
      q: 'You extended an LVM logical volume formatted with **XFS** (`lvextend -L +5G /dev/vg0/lv_logs`) without passing `-r`. What happens if you try to shrink it later, and how do you grow the mounted XFS filesystem now?',
      options: [
        'XFS cannot be shrunk online or offline; grow it while mounted using `sudo xfs_growfs /mount/point`.',
        'Shrink with `xfs_shrink` and grow with `resize2fs`.',
        'Unmount it first and run `mkfs.xfs -r`.',
        'Grow it with `resize2fs /dev/vg0/lv_logs`.'
      ],
      answer: 0,
      because: 'XFS supports online expansion via `xfs_growfs <mountpoint>` (while ext2/3/4 uses `resize2fs`), and XFS filesystems cannot be shrunk in place.'
    },
    {
      id: 'q-lnx-047',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'LVM',
      command: 'pvcreate',
      difficulty: 'core',
      q: 'In what sequence do you initialize a brand-new disk `/dev/vdc` into an existing LVM volume group `vg_store`?',
      options: [
        '`pvcreate /dev/vdc` -> `vgextend vg_store /dev/vdc` -> `lvextend` / `lvcreate`',
        '`lvcreate /dev/vdc` -> `vgcreate vg_store` -> `pvcreate`',
        '`mkfs.ext4 /dev/vdc` -> `vgextend vg_store /dev/vdc`',
        '`vgextend vg_store /dev/vdc` -> `fdisk` -> `pvcreate`'
      ],
      answer: 0,
      because: 'LVM builds bottom-up: prepare a Physical Volume (`pvcreate`), add it to a Volume Group (`vgextend` or `vgcreate`), then allocate Logical Volumes (`lvcreate` / `lvextend`).'
    },
    {
      id: 'q-lnx-048',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Storage',
      command: 'swapon',
      difficulty: 'exam',
      q: 'You create a 2 GiB swap file `/swapfile`. Before running `mkswap /swapfile` and `swapon /swapfile`, what permissions should `/swapfile` have and what `dd`/`fallocate` detail matters on ext4/XFS?',
      options: [
        'Mode `0600` owned by `root:root`, and ensure it is allocated without holes (contiguous blocks).',
        'Mode `0755` owned by `nobody` so user apps can page into it.',
        'Mode `0644` and formatted with `mkfs.ext4`.',
        'It must be placed inside `/tmp` so systemd mounts it.'
      ],
      answer: 0,
      because: '`swapon` warns or refuses world-readable swap files (`chmod 600 /swapfile`), and swap files must have no sparse holes (some filesystems like Btrfs/XFS require `dd` rather than `fallocate` or disabling CoW).'
    },
    {
      id: 'q-lnx-049',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Boot',
      command: 'grub',
      difficulty: 'exam',
      q: 'After modifying `GRUB_CMDLINE_LINUX` in `/etc/default/grub` on a Debian/Ubuntu BIOS or UEFI system, why do kernel boot arguments not appear on the next reboot?',
      options: [
        'You must regenerate `grub.cfg` with `sudo update-grub` (or `grub2-mkconfig -o ...` on RHEL-based systems).',
        '`/etc/default/grub` is read only when `systemctl daemon-reload` runs.',
        'GRUB ignores changes unless `mkfs` runs on `/boot`.',
        'Changes in `/etc/default/grub` apply only to rescue mode.'
      ],
      answer: 0,
      because: 'GRUB reads the compiled `grub.cfg` during boot, not `/etc/default/grub`. Regenerating the config via `update-grub` or `grub2-mkconfig` writes the new kernel parameters.'
    },
    {
      id: 'q-lnx-050',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Boot',
      command: 'systemctl isolate',
      difficulty: 'exam',
      q: 'While troubleshooting a server at the console, what is the main difference between `rescue.target` and `emergency.target`?',
      options: [
        '`rescue.target` mounts local filesystems and starts basic system initialization before a root shell; `emergency.target` mounts only `/` read-only with minimal services.',
        '`emergency.target` starts the GUI desktop; `rescue.target` is network-only.',
        '`rescue.target` wipes `/etc/fstab` before booting.',
        'Both are identical aliases for `multi-user.target`.'
      ],
      answer: 0,
      because: '`emergency.target` drops to a shell at the earliest possible stage (`/` mounted read-only, useful when `/etc/fstab` itself is broken), whereas `rescue.target` attempts local mounts and basic services first.'
    },
    {
      id: 'q-lnx-051',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Troubleshooting',
      command: 'umount',
      difficulty: 'core',
      q: '`umount /mnt/data` fails with `umount: /mnt/data: target is busy`. Which commands safely identify the shell or daemon holding `/mnt/data` open?',
      options: [
        '`lsof +D /mnt/data` or `fuser -vm /mnt/data`',
        '`df -i /mnt/data` or `blkid /mnt/data`',
        '`lsblk -f` or `partprobe`',
        '`mount -o ro /mnt/data`'
      ],
      answer: 0,
      because: '`lsof +D /mnt/data` (or `+f`) and `fuser -vm /mnt/data` list the exact PIDs, users, and current working directories keeping the mount busy.'
    },
    {
      id: 'q-lnx-052',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Storage',
      command: 'lsblk',
      difficulty: 'core',
      q: 'Which `lsblk` flag adds filesystem type, label, UUID, and mount point columns in one view?',
      options: [
        'lsblk -f',
        'lsblk -b',
        'lsblk -S',
        'lsblk -m'
      ],
      answer: 0,
      because: '`lsblk -f` (`--fs`) prints `FSTYPE`, `FSVER`, `LABEL`, `UUID`, `FSAVAIL`, `FSUSE%`, and `MOUNTPOINTS` alongside the block device tree.'
    },
    {
      id: 'q-lnx-053',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Troubleshooting',
      command: 'fsck',
      difficulty: 'core',
      q: 'Why must you NEVER run `fsck -y /dev/vdb1` while `/dev/vdb1` is mounted read-write?',
      options: [
        'Modifying on-disk metadata directly while the mounted kernel caches filesystem structures causes severe filesystem corruption.',
        '`fsck` automatically formats the partition to XFS.',
        '`fsck` deletes all files owned by non-root users.',
        'The partition will be permanently locked read-only.'
      ],
      answer: 0,
      because: 'The live kernel filesystem driver holds metadata and dirty buffers in memory; running `fsck` repair directly on the block device out-of-band corrupts the filesystem.'
    },
    {
      id: 'q-lnx-054',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Mounts',
      command: 'mount -o remount',
      difficulty: 'exam',
      q: 'In rescue mode, `/` is mounted read-only (`ro`), blocking edits to `/etc/fstab`. Which command remounts `/` read-write without unmounting it?',
      options: [
        'mount -o remount,rw /',
        'mount -a --force /',
        'umount -l / && mount /',
        'chmod +w /'
      ],
      answer: 0,
      because: '`mount -o remount,rw /` transitions the already-mounted root filesystem from `ro` to `rw` in place.'
    },
    {
      id: 'q-lnx-055',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Storage',
      command: 'partprobe',
      difficulty: 'exam',
      q: 'After adding a new partition to `/dev/sdb` with `fdisk` or `parted` while another partition on `/dev/sdb` is mounted, `/dev/sdb2` does not appear yet. Which command asks the kernel to re-read the partition table?',
      options: [
        'sudo partprobe /dev/sdb (or partx -u /dev/sdb)',
        'sudo pvdisplay /dev/sdb',
        'sudo systemctl restart systemd-journald',
        'sudo mount -a /dev/sdb'
      ],
      answer: 0,
      because: '`partprobe /dev/sdb` (or `partx -u /dev/sdb`) informs the Linux kernel of partition table changes without requiring a reboot.'
    },
    {
      id: 'q-lnx-056',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Storage',
      command: 'tune2fs',
      difficulty: 'exam',
      q: 'On an ext4 filesystem `/dev/vdb1`, 5% of blocks are reserved for root by default. On a 2 TiB dedicated data volume `/data`, how can you adjust reserved blocks to 1% safely?',
      options: [
        'sudo tune2fs -m 1 /dev/vdb1',
        'sudo xfs_admin -m 1 /dev/vdb1',
        'sudo mkfs.ext4 -m 1 /dev/vdb1',
        'sudo lvreduce -m 1 /dev/vdb1'
      ],
      answer: 0,
      because: '`tune2fs -m 1 /dev/vdb1` changes the reserved block percentage non-destructively (whereas `mkfs.ext4` would wipe all existing data!).'
    },
    {
      id: 'q-lnx-057',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Boot',
      command: 'initramfs',
      difficulty: 'exam',
      q: 'You add a new storage driver or LVM/crypto change needed to mount the root filesystem during early boot. What must be rebuilt so early boot succeeds?',
      options: [
        'The initramfs image (`update-initramfs -u` on Debian/Ubuntu or `dracut -f` on RHEL/Fedora).',
        'The `/etc/mtab` symlink.',
        'The `/var/cache/apt` package index.',
        'The BIOS/UEFI clock via `timedatectl`.'
      ],
      answer: 0,
      because: 'The kernel loads `initramfs` into memory before mounting `/` so early drivers, LVM activation, and LUKS unlock tools are available.'
    },
    {
      id: 'q-lnx-058',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'LVM',
      command: 'pvmove',
      difficulty: 'exam',
      q: 'You need to decommission failing disk `/dev/sdc1` which is part of volume group `vg_app`, while keeping the logical volumes mounted online. Which two commands migrate extents off `/dev/sdc1` and detach it?',
      options: [
        '`pvmove /dev/sdc1` followed by `vgreduce vg_app /dev/sdc1` (then `pvremove /dev/sdc1`)',
        '`vgremove vg_app /dev/sdc1` followed by `pvcreate /dev/sdc1`',
        '`lvreduce /dev/sdc1` followed by `umount /dev/sdc1`',
        '`dd if=/dev/sdc1 of=/dev/sdd1` while mounted'
      ],
      answer: 0,
      because: '`pvmove` safely relocates all allocated physical extents from `/dev/sdc1` onto other PVs with free space in `vg_app`; once empty, `vgreduce` removes it from the VG.'
    },
    {
      id: 'q-lnx-059',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Mounts',
      command: 'systemd.mount',
      difficulty: 'core',
      q: 'In `/etc/fstab`, what does the 6th field (`pass` number `0`, `1`, or `2`) control?',
      options: [
        'The order in which `fsck` checks filesystems at boot (`1` for root, `2` for other local ext filesystems, `0` to skip).',
        'The RAID parity level of the partition.',
        'The number of mount retries before timing out.',
        'Whether the filesystem is mounted read-only or read-write.'
      ],
      answer: 0,
      because: 'Field 6 of `/etc/fstab` is `fs_passno`: `1` is reserved for `/`, `2` for secondary local filesystems needing `fsck`, and `0` disables boot-time `fsck` (standard for XFS, swap, NFS, and tmpfs).'
    },
    {
      id: 'q-lnx-060',
      domain: '3.0 Storage, LVM, Mounts & Boot',
      topic: 'Show Output',
      command: 'lsblk',
      difficulty: 'core',
      q: 'Inspect the `lsblk` output below. Which statement accurately describes `/dev/vdb`?',
      code: 'NAME        MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS\nvda         253:0    0   40G  0 disk\n└─vda1      253:1    0   40G  0 part /\nvdb         253:16   0  100G  0 disk\n└─vdb1      253:17   0  100G  0 part\n  └─vg0-log 252:0    0   60G  0 lvm  /var/log',
      options: [
        '`vdb1` is a 100 GiB partition backing LVM logical volume `vg0-log` (60 GiB mounted at `/var/log`), leaving ~40 GiB unallocated in the volume group.',
        '`vdb` is mounted directly on `/` as a swap device.',
        '`vg0-log` is read-only (`RO=1`).',
        '`vdb1` cannot be expanded because it has no partition table.'
      ],
      answer: 0,
      because: '`vdb1` is a 100G `part` containing LVM `vg0-log` (`60G`, mounted at `/var/log`), meaning roughly 40G of capacity remains unallocated in the VG.'
    },

    // =========================================================================
    // 4.0 Processes, Performance & Scheduling (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-061',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'kill',
      difficulty: 'core',
      q: 'Why should an administrator try `kill -15 <pid>` (`SIGTERM`) before resorting to `kill -9 <pid>` (`SIGKILL`)?',
      options: [
        '`SIGTERM` allows the process to catch the signal, flush buffers, close sockets, and clean up lock/PID files; `SIGKILL` terminates immediately in the kernel with no cleanup.',
        '`SIGTERM` only pauses the process so it can be resumed with `fg`.',
        '`SIGKILL` cannot terminate processes owned by non-root users.',
        '`SIGTERM` reloads configuration without stopping the PID.'
      ],
      answer: 0,
      because: '`SIGTERM` (15) is catchable for graceful shutdown, whereas `SIGKILL` (9) cannot be caught, blocked, or ignored, risking half-written state or stale lock files.'
    },
    {
      id: 'q-lnx-062',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'kill -HUP',
      difficulty: 'core',
      q: 'What does sending `SIGHUP` (`kill -1 <pid>` or `systemctl reload`) conventionally tell well-behaved Linux daemons like `sshd` or `nginx` to do?',
      options: [
        'Re-read configuration files and reopen log files without dropping active client connections.',
        'Dump core memory to `/var/crash` and exit.',
        'Lower CPU scheduling priority to `nice +19`.',
        'Terminate all child worker processes abruptly.'
      ],
      answer: 0,
      because: 'Daemons commonly trap `SIGHUP` (signal 1) to perform a graceful configuration reload or log rotation without restarting the master process.'
    },
    {
      id: 'q-lnx-063',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Show Output',
      command: 'ps aux',
      difficulty: 'exam',
      q: 'You run `ps aux` and see a process in `Z` state (`defunct`), and `kill -9` on its PID has no effect. Why, and how do you clear it?',
      code: 'appuser  14822  0.0  0.0      0     0 ?        Z    08:11   0:00 [report.py] <defunct>',
      options: [
        'It is a zombie process that already exited; only its entry remains until its parent process reaps its exit status (or the parent is killed/restarted so PID 1 reaps it).',
        'It is stuck in kernel disk I/O wait; reboot is always mandatory.',
        'It is consuming 100% of swap; run `swapoff -a`.',
        'It is paused by `Ctrl+Z`; send `SIGCONT` (`kill -18`) to clear it.'
      ],
      answer: 0,
      because: 'A zombie (`Z`) process is already dead (note 0 RSS/VSZ); `kill -9` does nothing to an exited process. Its parent must `wait()` on it, or if the parent is hung, killing the parent causes PID 1 (`systemd`) to adopt and reap it.'
    },
    {
      id: 'q-lnx-064',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Show Output',
      command: 'ps',
      difficulty: 'exam',
      q: 'Why can a process in `D` state (uninterruptible sleep) ignore `kill -9` and still drive up system load average?',
      options: [
        'Processes in `D` state are blocked inside a kernel syscall (usually stuck NFS or failing disk I/O) and are counted in the load average while waiting.',
        '`D` state means the process is running a high-priority real-time infinite loop.',
        '`D` state processes are waiting for interactive terminal input.',
        '`D` state means `systemd` paused the unit via cgroups.'
      ],
      answer: 0,
      because: 'Uninterruptible sleep (`D`) cannot process signals until the underlying kernel I/O completes or times out; Linux includes runnable (`R`) plus uninterruptible (`D`) tasks in the load average.'
    },
    {
      id: 'q-lnx-065',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'free -h',
      difficulty: 'core',
      q: 'Inspect the `free -h` output below. How much memory is genuinely usable for starting a new application before swapping?',
      code: '              total   used   free   shared  buff/cache  available\nMem:           15Gi  3.8Gi  420Mi    128Mi       11Gi       11Gi\nSwap:         2.0Gi     0B  2.0Gi',
      options: [
        'Only 420 MiB (`free`), so the server is nearly out of memory.',
        'About 11 GiB (`available`), because Linux uses unused RAM for reclaimable page cache (`buff/cache`).',
        '15 GiB (`total`) minus 2.0 GiB swap.',
        '128 MiB (`shared`).'
      ],
      answer: 1,
      because: 'Linux aggressively caches disk reads in `buff/cache` and reclaims it immediately when processes need RAM. Always inspect the `available` column rather than `free`.'
    },
    {
      id: 'q-lnx-066',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'uptime',
      difficulty: 'exam',
      q: 'A **4-vCPU** server reports `load average: 8.40, 6.20, 4.10` and CPU utilization shows `%wa` (iowait) at 65% while `%us` is 10%. What is the bottleneck?',
      options: [
        'Storage/I/O latency is causing tasks to queue in `D` state, overloading the 4 vCPUs.',
        'User-space PHP/Python math loops have saturated every CPU core.',
        'Network MTU is set too low.',
        '4.10 is healthy because load average is measured out of 100.'
      ],
      answer: 0,
      because: 'Load above the vCPU count (4) paired with high `%wa` (I/O wait) indicates tasks waiting on slow or stalled disk/NFS I/O rather than pure CPU compute.'
    },
    {
      id: 'q-lnx-067',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'renice',
      difficulty: 'core',
      q: 'A running backup compression job (`PID 4421`) is competing with web workers. How do you lower its CPU scheduling priority to the lowest normal priority (`+19`) without restarting it?',
      options: [
        'sudo renice -n 19 -p 4421',
        'sudo nice -n -20 -p 4421',
        'sudo renice -n -19 -p 4421',
        'sudo ionice -c 0 -p 4421'
      ],
      answer: 0,
      because: 'Linux nice values range from `-20` (highest priority) to `+19` (lowest priority). `renice -n 19 -p <pid>` adjusts an already-running process.'
    },
    {
      id: 'q-lnx-068',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'dmesg',
      difficulty: 'exam',
      q: 'A Java worker dies silently with no stack trace in its own log. Checking `dmesg -T` shows `Out of memory: Killed process 9210 (java) total-vm:6142812kB, anon-rss:4012000kB`. What happened?',
      options: [
        'The Linux kernel OOM killer terminated the process (via `SIGKILL`) because system or cgroup memory was exhausted.',
        'A scheduled `cron` job ran `systemctl stop java`.',
        'The JVM hit a syntax error in `/etc/java.conf`.',
        'The binary exceeded its maximum inode limit.'
      ],
      answer: 0,
      because: 'When physical/cgroup RAM and swap are exhausted, the kernel Out-Of-Memory (OOM) killer selects a high `oom_score` process and sends `SIGKILL` (`dmesg` / `journalctl -k` records it).'
    },
    {
      id: 'q-lnx-069',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Scheduling',
      command: 'crontab',
      difficulty: 'core',
      q: 'In a user `crontab`, when does `15 2 * * 1-5 /usr/local/bin/backup.sh` run?',
      options: [
        'At 02:15 every Monday through Friday.',
        'Every 15 minutes past every 2nd hour on the 1st and 5th of the month.',
        'At 15:02 every Sunday through Thursday.',
        'Every 2 hours and 15 minutes indefinitely.'
      ],
      answer: 0,
      because: 'Crontab fields are `minute hour day-of-month month day-of-week`: `15 2 * * 1-5` runs at 02:15 on weekdays (1=Mon .. 5=Fri).'
    },
    {
      id: 'q-lnx-070',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Scheduling',
      command: '/etc/cron.d',
      difficulty: 'exam',
      q: 'Why does copying a user crontab line `* * * * * /opt/check.sh` directly into `/etc/cron.d/check` fail to run?',
      options: [
        'System-wide files in `/etc/cron.d/` and `/etc/crontab` require a 6th username field before the command (e.g., `* * * * * root /opt/check.sh`).',
        '`/etc/cron.d/` only executes scripts ending in `.cron`.',
        '`/etc/cron.d/` ignores minute `*` wildcards.',
        'Cron requires `chmod 777` on `/etc/cron.d/check`.'
      ],
      answer: 0,
      because: 'Unlike per-user `crontab -e` files, system cron files (`/etc/crontab` and `/etc/cron.d/*`) include an explicit `<user>` field between day-of-week and command, and must have safe `root` ownership without group/world write bits.'
    },
    {
      id: 'q-lnx-071',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'ulimit',
      difficulty: 'exam',
      q: 'A high-concurrency Nginx worker logs `accept() failed (24: Too many open files)`. Which limit was hit and where are persistent limits configured for systemd services?',
      options: [
        'Per-process open file descriptors (`RLIMIT_NOFILE` / `ulimit -n`); configure `LimitNOFILE=` in the systemd unit override.',
        'System-wide swap limit; increase `/swapfile`.',
        'Number of TCP ports in `/etc/services`; edit `/etc/services`.',
        'CPU shares; set `Nice=-20`.'
      ],
      answer: 0,
      because: 'Error `EMFILE` (`24: Too many open files`) means the process reached its open file-descriptor limit (`ulimit -n`). For systemd services, `/etc/security/limits.conf` is bypassed; use `LimitNOFILE=` in a systemd drop-in.'
    },
    {
      id: 'q-lnx-072',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Show Output',
      command: 'vmstat',
      difficulty: 'exam',
      q: 'Inspect the `vmstat 1 3` excerpt below. Which pair of columns confirms the server is actively thrashing memory to and from swap?',
      code: 'procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----\n r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st\n 4  3 980200  64120   8100 120400 1420 2180  1840  2310 4210 9820 12 18  0 70  0',
      options: [
        'Sustained high `si` (swap-in) and `so` (swap-out) values paired with high `b` (blocked) and `wa` (I/O wait).',
        'High `cs` (context switches) and `in` (interrupts) alone.',
        '`st` (steal time) equal to `0`.',
        '`buff` lower than `cache`.'
      ],
      answer: 0,
      because: 'Having non-zero `swpd` alone may just mean cold pages were swapped earlier, whereas sustained non-zero `si` and `so` (kilobytes/sec read from and written to swap) proves active memory thrashing.'
    },
    {
      id: 'q-lnx-073',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'nohup',
      difficulty: 'core',
      q: 'You start a 40-minute database migration over SSH with `./migrate.sh &`, then close your SSH session cleanly or get disconnected, and the script dies. Which tool keeps a job detached from `SIGHUP` across disconnects (or lets you reattach)?',
      options: [
        'Run it inside `tmux`/`screen`, or launch with `nohup ./migrate.sh > migrate.log 2>&1 &`.',
        'Run `./migrate.sh` with `nice -n 10`.',
        'Press `Ctrl+C` before logging out.',
        'Put `export PERSIST=1` in `/etc/profile`.'
      ],
      answer: 0,
      because: '`tmux`/`screen` provides a detachable persistent pseudo-terminal; `nohup` ignores `SIGHUP` and redirects output so closing the SSH TTY does not kill the background process.'
    },
    {
      id: 'q-lnx-074',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'strace',
      difficulty: 'exam',
      q: 'A compiled binary exits immediately with `Permission denied` without printing which file failed. Which diagnostic command traces every `openat`/`execve` syscall of `./worker` to reveal the exact missing or denied path?',
      options: [
        'strace -e trace=file ./worker',
        'lsof -c worker',
        'ldd ./worker',
        'nm ./worker'
      ],
      answer: 0,
      because: '`strace -e trace=file ./worker` traces file-related system calls and shows the exact path and kernel `errno` (such as `EACCES` or `ENOENT`).'
    },
    {
      id: 'q-lnx-075',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'sysctl',
      difficulty: 'exam',
      q: 'Which command writes and persists the kernel parameter `vm.swappiness = 10` across reboots?',
      options: [
        'Add `vm.swappiness = 10` under `/etc/sysctl.d/99-tuning.conf` and apply immediately with `sudo sysctl --system`.',
        'Run `echo 10 > /proc/sys/vm/swappiness` without editing any config file.',
        'Add `vm.swappiness=10` to `/etc/fstab` and run `mount -a`.',
        'Run `ulimit -s 10` in `~/.bashrc`.'
      ],
      answer: 0,
      because: 'Writing to `/proc/sys/...` or running `sysctl -w` changes runtime behavior only until reboot; persisting requires `/etc/sysctl.d/*.conf` (or `/etc/sysctl.conf`) applied via `sysctl --system`.'
    },
    {
      id: 'q-lnx-076',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'pkill',
      difficulty: 'core',
      q: 'You want to send `SIGTERM` to all processes whose full command line contains `/opt/etl/worker.py`. Which `pkill` flag matches the full argument list instead of only the 15-character process name?',
      options: [
        'pkill -f "/opt/etl/worker.py"',
        'pkill -x "/opt/etl/worker.py"',
        'pkill -u "/opt/etl/worker.py"',
        'killall -9 "/opt/etl/worker.py"'
      ],
      answer: 0,
      because: 'Without `-f`, `pkill`/`pgrep` matches only the truncated process name (`python3`, max 15 chars). `-f` matches against the full command line.'
    },
    {
      id: 'q-lnx-077',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Performance',
      command: 'iostat',
      difficulty: 'exam',
      q: 'In `iostat -xz 1`, disk `nvme0n1` shows `%util` near `99.5%` and `await` (average I/O wait time) jumping from `0.8 ms` to `48 ms`. What does this indicate?',
      options: [
        'The storage device queue is saturated and I/O requests are experiencing heavy latency.',
        'The NVMe drive is 99.5% full of files.',
        'CPU temperature has reached 99.5°C.',
        'The network interface dropped 48% of packets.'
      ],
      answer: 0,
      because: '`%util` near 100% combined with rising `await` (queue + service latency in ms) indicates storage bandwidth/IOPS saturation.'
    },
    {
      id: 'q-lnx-078',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Scheduling',
      command: 'at',
      difficulty: 'core',
      q: 'Which command schedules a one-time reboot or maintenance script to run tonight at `23:30` without creating a recurring cron job?',
      options: [
        'echo "/usr/local/sbin/maint.sh" | at 23:30',
        'crontab -1 23:30 /usr/local/sbin/maint.sh',
        'watch -n 23:30 /usr/local/sbin/maint.sh',
        'nohup /usr/local/sbin/maint.sh 23:30'
      ],
      answer: 0,
      because: 'The `at` daemon (`atd`) runs one-off queued commands at a specified future time (`at 23:30`, inspect with `atq`, cancel with `atrm`).'
    },
    {
      id: 'q-lnx-079',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'systemd-cgls',
      difficulty: 'exam',
      q: 'A systemd service unit is limited with `MemoryMax=512M` and `CPUQuota=50%`. Which kernel subsystem enforces those per-service resource caps and which command shows the unit hierarchy?',
      options: [
        'Control groups (`cgroups` v2), inspected via `systemd-cgls` or `systemd-cgtop`.',
        'POSIX ACLs, inspected via `getfacl`.',
        'AppArmor profiles, inspected via `aa-status`.',
        'Netfilter tables, inspected via `nft list ruleset`.'
      ],
      answer: 0,
      because: 'systemd places every unit in a dedicated cgroup slice/scope to account for and enforce CPU, memory, and I/O limits; `systemd-cgls` and `systemd-cgtop` inspect them.'
    },
    {
      id: 'q-lnx-080',
      domain: '4.0 Processes, Performance & Scheduling',
      topic: 'Processes',
      command: 'lsof',
      difficulty: 'core',
      q: 'You need to know which process currently holds `/var/lib/dpkg/lock-frontend` open so you can verify whether unattended-upgrades is running. Which command displays the exact PID and command?',
      options: [
        'sudo lsof /var/lib/dpkg/lock-frontend',
        'stat /var/lib/dpkg/lock-frontend',
        'ps -ef /var/lib/dpkg/lock-frontend',
        'find /proc -name lock-frontend'
      ],
      answer: 0,
      because: '`lsof <path>` lists every process currently holding that specific file open, including PID, user, FD mode, and command name.'
    },

    // =========================================================================
    // 5.0 Networking, DNS, SSH & Firewalls (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-081',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'ss -tulpn',
      difficulty: 'core',
      q: 'Inspect the `ss -tulpn` output below. Why can a local `curl http://127.0.0.1:8080` succeed on the server while external hosts get `Connection refused`?',
      code: 'Netid  State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process\ntcp    LISTEN  0       128     127.0.0.1:8080       0.0.0.0:*          users:(("node",pid=2214,fd=18))',
      options: [
        'The application socket is bound exclusively to the loopback address `127.0.0.1:8080` instead of `0.0.0.0:8080` or the server LAN IP.',
        'TCP `Recv-Q` is 0, meaning the kernel dropped all packets.',
        'Port 8080 is only valid for UDP.',
        'The default gateway on the server is missing.'
      ],
      answer: 0,
      because: 'Listening on `127.0.0.1:8080` restricts acceptance to loopback traffic on the same host; remote clients reaching the NIC IP receive TCP RST (`Connection refused`).'
    },
    {
      id: 'q-lnx-082',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'DNS',
      command: '/etc/nsswitch.conf',
      difficulty: 'exam',
      q: 'You add `10.20.30.40 internal-db` to `/etc/hosts`, yet `getent hosts internal-db` still queries external DNS instead of returning `10.20.30.40`. Which file controls the lookup order between `/etc/hosts` and DNS?',
      options: [
        '/etc/nsswitch.conf (`hosts: files dns ...`)',
        '/etc/host.allow',
        '/etc/sysctl.conf',
        '/etc/ssh/sshd_config'
      ],
      answer: 0,
      because: 'The `hosts:` line in `/etc/nsswitch.conf` determines whether `files` (`/etc/hosts`) is consulted before `dns` (or `resolve` for `systemd-resolved`).'
    },
    {
      id: 'q-lnx-083',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'DNS',
      command: 'dig',
      difficulty: 'core',
      q: 'Which `dig` command queries DNS server `10.0.0.53` directly for the `MX` records of `halcyon.example` and prints only the short answer lines?',
      options: [
        'dig @10.0.0.53 halcyon.example MX +short',
        'dig -s 10.0.0.53 halcyon.example MX --brief',
        'nslookup -mx @10.0.0.53 halcyon.example',
        'host -r 10.0.0.53 halcyon.example'
      ],
      answer: 0,
      because: '`@10.0.0.53` targets that specific resolver, `MX` sets the record type, and `+short` returns concise answer records.'
    },
    {
      id: 'q-lnx-084',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'SSH',
      command: 'sshd -t',
      difficulty: 'exam',
      q: 'Before restarting `sshd` after changing `/etc/ssh/sshd_config` over a remote SSH session, which two safety practices prevent locking yourself out?',
      options: [
        'Validate syntax with `sudo sshd -t`, keep an already-authenticated root/admin SSH session open, and test a fresh login in a second terminal before closing.',
        'Run `systemctl stop sshd` first so the port is free while editing.',
        'Set `PermitRootLogin yes` and `PasswordAuthentication yes` temporarily.',
        'Reboot immediately so systemd tests the config.'
      ],
      answer: 0,
      because: '`sshd -t` catches configuration syntax errors before reload/restart, and keeping an active session open lets you roll back if a policy change blocks new logins.'
    },
    {
      id: 'q-lnx-085',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'SSH',
      command: '~/.ssh/authorized_keys',
      difficulty: 'exam',
      q: 'Public-key SSH login for user `deploy` fails even though their public key is inside `/home/deploy/.ssh/authorized_keys`. `auth.log` records `Authentication refused: bad ownership or modes for directory /home/deploy/.ssh`. What modes fix this?',
      options: [
        '`chmod 700 /home/deploy/.ssh` and `chmod 600 /home/deploy/.ssh/authorized_keys` (and ensure `/home/deploy` is not group/world-writable).',
        '`chmod 755 /home/deploy/.ssh` and `chmod 644 /home/deploy/.ssh/authorized_keys`.',
        '`chmod 777 /home/deploy/.ssh` so `sshd` can read any key.',
        'Run `ssh-keygen -R` on the server.'
      ],
      answer: 0,
      because: 'With `StrictModes yes` (default), `sshd` refuses key auth if the user’s home, `~/.ssh`, or `~/.ssh/authorized_keys` can be written by other users.'
    },
    {
      id: 'q-lnx-086',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'ip route get',
      difficulty: 'exam',
      q: 'On a multi-homed Linux router with multiple routing tables and policy rules, which command asks the kernel for the exact outgoing interface, source IP, and next-hop gateway chosen for destination `198.51.100.42`?',
      options: [
        'ip route get 198.51.100.42',
        'ip addr show 198.51.100.42',
        'netstat -a 198.51.100.42',
        'arp -a 198.51.100.42'
      ],
      answer: 0,
      because: '`ip route get <dst>` invokes the kernel’s actual FIB/policy-routing lookup and returns the winning route, `dev`, `via`, and `src` IP.'
    },
    {
      id: 'q-lnx-087',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Firewalls',
      command: 'iptables',
      difficulty: 'exam',
      q: 'Examine the `INPUT` chain excerpt below. Why are inbound SSH packets to port 22 from `10.10.5.9` still being dropped?',
      code: 'Chain INPUT (policy DROP)\n1   ACCEPT  all  --  *  *  0.0.0.0/0   0.0.0.0/0  ctstate RELATED,ESTABLISHED\n2   DROP    tcp  --  *  *  0.0.0.0/0   0.0.0.0/0  tcp dpt:22\n3   ACCEPT  tcp  --  *  *  10.10.5.0/24 0.0.0.0/0 tcp dpt:22',
      options: [
        'Rule 2 matches all TCP port 22 traffic first (`first-match-wins`) and drops it before rule 3 is ever evaluated.',
        'Rule 1 blocks `RELATED,ESTABLISHED` traffic on port 22.',
        'Chain `INPUT` only filters outbound packets.',
        'Port 22 requires `UDP` in addition to `TCP`.'
      ],
      answer: 0,
      because: 'Netfilter/`iptables` evaluates rules top-to-bottom and stops at the first matching terminating target (`DROP` at rule 2). Specific `ACCEPT` rules must precede broader `DROP` rules (`iptables -I INPUT 2 ...`).'
    },
    {
      id: 'q-lnx-088',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Packet Capture',
      command: 'tcpdump',
      difficulty: 'exam',
      q: 'You want to capture up to 100 packets on interface `eth0` involving host `10.5.1.10` and TCP port `443`, disabling slow DNS lookups (`-n`), and save them to `tls.pcap`. Which command is right?',
      options: [
        'sudo tcpdump -i eth0 -nn -c 100 -w tls.pcap "host 10.5.1.10 and tcp port 443"',
        'sudo tcpdump -i any -r tls.pcap -c 100 "port 443"',
        'sudo tcpdump -eth0 -n 100 -o tls.pcap 10.5.1.10:443',
        'sudo ss -i eth0 -w tls.pcap host 10.5.1.10'
      ],
      answer: 0,
      because: '`-i eth0` sets the interface, `-nn` disables both IP and port name resolution, `-c 100` stops after 100 packets, and `-w tls.pcap` writes raw binary packets (`-r` reads a saved pcap).'
    },
    {
      id: 'q-lnx-089',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Firewalls',
      command: 'ufw',
      difficulty: 'core',
      q: 'Using `ufw` on Ubuntu, how do you allow inbound HTTPS (`443/tcp`) ONLY from subnet `192.168.50.0/24`?',
      options: [
        'sudo ufw allow from 192.168.50.0/24 to any port 443 proto tcp',
        'sudo ufw allow 443/tcp from 192.168.50.0/24',
        'sudo ufw permit tcp 443 src 192.168.50.0/24',
        'sudo ufw allow in on 192.168.50.0/24 port 443'
      ],
      answer: 0,
      because: 'UFW extended rule syntax uses `ufw allow from <cidr> to any port <port> proto <tcp|udp>`.'
    },
    {
      id: 'q-lnx-090',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'ip neigh',
      difficulty: 'core',
      q: 'Which `iproute2` command replaces legacy `arp -an` to display the IPv4 ARP and IPv6 NDP neighbor cache?',
      options: [
        'ip neigh show',
        'ip link show',
        'ip rule show',
        'ip maddr show'
      ],
      answer: 0,
      because: '`ip neigh` (`ip neighbor`) inspects and manages the kernel’s Layer 2 neighbor table (both ARP for IPv4 and NDP for IPv6).'
    },
    {
      id: 'q-lnx-091',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'curl',
      difficulty: 'exam',
      q: 'An internal HTTPS service fails certificate validation during `curl https://api.internal/`, but you want to inspect the TLS handshake, resolved IP, certificate subject/SAN, and HTTP headers without modifying system trust. Which flags give that diagnostic trace?',
      options: [
        'curl -vI https://api.internal/ (or with `-k` solely for temporary inspection)',
        'curl -s -o /dev/null https://api.internal/',
        'curl -X TRACE --silent https://api.internal/',
        'curl --ping https://api.internal/'
      ],
      answer: 0,
      because: '`-v` (`--verbose`) prints DNS resolution, TCP connect, TLS cipher/certificate details, and HTTP headers, while `-I` issues a `HEAD` request (adding `-k` temporarily bypasses cert failure only for diagnostic inspection).'
    },
    {
      id: 'q-lnx-092',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'sysctl',
      difficulty: 'exam',
      q: 'A Linux host acts as a router/NAT gateway between `eth0` and `eth1`, but packets arriving on `eth0` destined for `eth1`’s subnet are silently dropped despite valid routes. Which kernel setting is likely `0`?',
      options: [
        'net.ipv4.ip_forward (must be `1`)',
        'net.ipv4.tcp_syncookies',
        'net.core.somaxconn',
        'net.ipv4.icmp_echo_ignore_all'
      ],
      answer: 0,
      because: 'By default on servers, `net.ipv4.ip_forward = 0`, which prevents the kernel from forwarding packets between interfaces; enable it via `sysctl -w net.ipv4.ip_forward=1` and `/etc/sysctl.d/`.'
    },
    {
      id: 'q-lnx-093',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Firewalls',
      command: 'nft',
      difficulty: 'exam',
      q: 'On modern Debian/RHEL Linux distributions, which unified tool inspects the native `nftables` kernel firewall ruleset across IPv4, IPv6, and ARP?',
      options: [
        'sudo nft list ruleset',
        'sudo iptables-show --all',
        'sudo sysctl -a | grep firewall',
        'sudo ss --firewall'
      ],
      answer: 0,
      because: '`nft list ruleset` displays all active `nftables` tables, chains, sets, and rules atomically.'
    },
    {
      id: 'q-lnx-094',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'SSH',
      command: 'ssh -L',
      difficulty: 'exam',
      q: 'A PostgreSQL instance on `db01` listens only on `127.0.0.1:5432`. From your admin workstation, which SSH command forwards local port `15432` through `bastion` to `db01`’s loopback port `5432`?',
      options: [
        'ssh -N -L 15432:127.0.0.1:5432 admin@db01 (or via `-J admin@bastion`)',
        'ssh -R 15432:127.0.0.1:5432 admin@db01',
        'ssh -D 5432 admin@db01',
        'ssh -p 5432 admin@db01'
      ],
      answer: 0,
      because: '`-L local_port:target_host:target_port` creates a local TCP port forward evaluated from the SSH server’s perspective (`127.0.0.1:5432` on `db01`), and `-N` skips opening an interactive shell.'
    },
    {
      id: 'q-lnx-095',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'DNS',
      command: 'resolvectl',
      difficulty: 'core',
      q: 'On a system using `systemd-resolved` (`/etc/resolv.conf` points to `127.0.0.53`), which command displays per-interface upstream DNS servers and search domains?',
      options: [
        'resolvectl status',
        'systemctl list-dns',
        'ip dns show',
        'named-checkconf -z'
      ],
      answer: 0,
      because: '`resolvectl status` (formerly `systemd-resolve --status`) prints the active DNS servers, DNSSEC status, and search domains per link.'
    },
    {
      id: 'q-lnx-096',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'ping -M do',
      difficulty: 'exam',
      q: 'Small SSH commands work over a VPN tunnel, while large `scp` transfers hang. How do you test the maximum unfragmented Path MTU (`1400` payload + 28 byte IP/ICMP header) from Linux?',
      options: [
        'ping -M do -s 1400 10.8.0.1',
        'ping -f -c 1400 10.8.0.1',
        'traceroute -s 1400 10.8.0.1',
        'ip link set mtu 1400 lo'
      ],
      answer: 0,
      because: '`-M do` sets the Don’t Fragment (DF) bit on IPv4 packets and `-s 1400` sets a 1400-byte ICMP payload (1428-byte IP packet), detecting black-holed PMTUD links.'
    },
    {
      id: 'q-lnx-097',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Firewalls',
      command: 'firewall-cmd',
      difficulty: 'core',
      q: 'On RHEL/AlmaLinux/Fedora, you run `sudo firewall-cmd --add-service=https` without `--permanent`. What happens after a reboot?',
      options: [
        'The HTTPS rule disappears because omitting `--permanent` updates only the runtime firewall configuration.',
        'It persists automatically after 60 seconds.',
        'It locks all other services out.',
        'It applies only to IPv6 traffic.'
      ],
      answer: 0,
      because: '`firewall-cmd` edits the runtime config unless `--permanent` is given (typically run both or add `--permanent` followed by `firewall-cmd --reload`, or use `--runtime-to-permanent`).'
    },
    {
      id: 'q-lnx-098',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Networking',
      command: 'ethtool',
      difficulty: 'core',
      q: 'Which command checks physical link detection, negotiated speed/duplex, and NIC ring/driver statistics on interface `ens192`?',
      options: [
        'ethtool ens192 (and ethtool -S ens192)',
        'ip link stats ens192 --duplex',
        'ss -s ens192',
        'nmcli phy ens192'
      ],
      answer: 0,
      because: '`ethtool <iface>` reports link detected, speed, duplex, and autonegotiation; `ethtool -S <iface>` dumps driver-level RX/TX drop and CRC counters.'
    },
    {
      id: 'q-lnx-099',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'SSH',
      command: 'ssh-copy-id',
      difficulty: 'core',
      q: 'Which tool safely installs your local public key (`~/.ssh/id_ed25519.pub`) onto a remote host’s `authorized_keys` while ensuring `~/.ssh` and file permissions are created securely?',
      options: [
        'ssh-copy-id -i ~/.ssh/id_ed25519.pub ops@host01',
        'scp ~/.ssh/id_ed25519 ops@host01:~/.ssh/',
        'ssh-keygen -p ops@host01',
        'ssh-add -L ops@host01'
      ],
      answer: 0,
      because: '`ssh-copy-id` appends only the public key (never the private key!) to remote `~/.ssh/authorized_keys` and ensures strict directory/file permissions.'
    },
    {
      id: 'q-lnx-100',
      domain: '5.0 Networking, DNS, SSH & Firewalls',
      topic: 'Show Output',
      command: 'ip -s link',
      difficulty: 'exam',
      q: 'Inspect the `ip -s link show eth0` output below. What symptom is directly visible in the RX counters?',
      code: '2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP\n    RX: bytes   packets  errors  dropped  missed  mcast\n        948120  1240     0       412      0       18',
      options: [
        'The interface link is UP (`LOWER_UP`), and 412 inbound packets were dropped (e.g., kernel buffer/qlen or unrecognized L2/VLAN/firewall drop).',
        'The Ethernet cable is unplugged (`NO-CARRIER`).',
        'The MTU is too small for standard 1500-byte Ethernet frames.',
        'Outbound TX collisions exceeded the limit.'
      ],
      answer: 0,
      because: '`<UP,LOWER_UP>` confirms physical carrier and admin up, while `RX dropped 412` shows inbound frames discarded at the NIC/driver or host stack.'
    },

    // =========================================================================
    // 6.0 Shell Scripting, Text, Packages & Security (20 questions)
    // =========================================================================
    {
      id: 'q-lnx-101',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: 'set -euo pipefail',
      difficulty: 'exam',
      q: 'In a Bash automation script, what does placing `set -euo pipefail` near the top prevent?',
      options: [
        'Silently continuing after a failing command (`-e`), expanding unset variables to empty strings (`-u`), or masking a failed command earlier in a pipeline (`-o pipefail`).',
        'Running the script as a non-root user.',
        'Redirecting stderr to `/dev/null`.',
        'Expanding wildcards (`*`) inside loops.'
      ],
      answer: 0,
      because: '`set -e` exits on non-zero status, `set -u` treats unset variables as errors (catching typos like `rm -rf "$DIR/"`), and `pipefail` ensures a pipeline returns the rightmost non-zero exit code.'
    },
    {
      id: 'q-lnx-102',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: 'quoting',
      difficulty: 'core',
      q: 'What is the output of running `ENV=prod; echo \'$ENV\' "$ENV"` in Bash?',
      options: [
        '$ENV prod',
        'prod prod',
        '$ENV $ENV',
        'prod $ENV'
      ],
      answer: 0,
      because: 'Single quotes (`\'...\'`) preserve every character literally, suppressing parameter expansion; double quotes (`"..."`) perform `$ENV` expansion while preventing word splitting and globbing.'
    },
    {
      id: 'q-lnx-103',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'grep',
      difficulty: 'core',
      q: 'You want to count how many lines in `/var/log/auth.log` match `Failed password` (case-insensitive) without printing the lines themselves. Which `grep` invocation does that?',
      options: [
        'grep -ic "Failed password" /var/log/auth.log',
        'grep -vn "Failed password" /var/log/auth.log',
        'grep -lw "Failed password" /var/log/auth.log',
        'grep -o "Failed password" /var/log/auth.log'
      ],
      answer: 0,
      because: '`-i` ignores case and `-c` outputs only the count of matching lines.'
    },
    {
      id: 'q-lnx-104',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'awk',
      difficulty: 'exam',
      q: 'Which `awk` command prints only usernames (column 1) from `/etc/passwd` whose login shell (column 7) equals `/bin/bash`?',
      options: [
        'awk -F: \'$7 == "/bin/bash" {print $1}\' /etc/passwd',
        'awk -F, \'$7 = "/bin/bash" {print $0}\' /etc/passwd',
        'awk \'$1 == "/bin/bash" {print $7}\' /etc/passwd',
        'awk -d: \'$6 == "/bin/bash" {print $1}\' /etc/passwd'
      ],
      answer: 0,
      because: '`-F:` sets the field separator to `:`, `$7 == "/bin/bash"` filters rows on the 7th field, and `{print $1}` prints the username.'
    },
    {
      id: 'q-lnx-105',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'sed',
      difficulty: 'exam',
      q: 'You want to replace every occurrence of `port=8080` with `port=8443` in `/etc/app/app.conf` in place, saving a `.bak` backup copy first. Which `sed` command does this safely?',
      options: [
        'sudo sed -i.bak \'s/port=8080/port=8443/g\' /etc/app/app.conf',
        'sudo sed \'s/port=8080/port=8443/\' /etc/app/app.conf',
        'sudo sed -r \'g/port=8080/port=8443/\' /etc/app/app.conf',
        'sudo sed -e \'s/port=8443/port=8080/w\' /etc/app/app.conf'
      ],
      answer: 0,
      because: '`-i.bak` edits the file in place while writing the original to `app.conf.bak`, and the `g` modifier replaces all occurrences on a line.'
    },
    {
      id: 'q-lnx-106',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'sort | uniq -c',
      difficulty: 'core',
      q: 'Why must `uniq -c` normally be preceded by `sort` when counting distinct client IPs in an access log?',
      options: [
        '`uniq` only collapses *adjacent* identical lines, so unsorted duplicate IPs elsewhere in the file would otherwise be counted separately.',
        '`uniq` rejects any file that is not sorted alphabetically.',
        '`sort` converts IPv4 addresses into hostnames for `uniq`.',
        '`uniq` skips line 1 unless `sort` runs first.'
      ],
      answer: 0,
      because: '`uniq` compares neighboring lines in a single pass; sorting groups identical lines together (`sort ips.txt | uniq -c | sort -nr`).'
    },
    {
      id: 'q-lnx-107',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Archiving',
      command: 'tar',
      difficulty: 'core',
      q: 'Which `tar` command extracts a gzip-compressed archive `/tmp/site.tar.gz` into `/srv/restore` without changing your current working directory?',
      options: [
        'tar -xzf /tmp/site.tar.gz -C /srv/restore',
        'tar -czf /tmp/site.tar.gz -C /srv/restore',
        'tar -tzf /tmp/site.tar.gz /srv/restore',
        'tar -xjf /tmp/site.tar.gz -d /srv/restore'
      ],
      answer: 0,
      because: '`-x` extracts, `-z` filters through gzip (note `-j` is bzip2, `-J` is xz), `-f` specifies the archive file, and `-C` changes target directory before extracting.'
    },
    {
      id: 'q-lnx-108',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: 'redirection',
      difficulty: 'exam',
      q: 'Why does `./build.sh 2>&1 > build.log` NOT write standard error (`stderr`) into `build.log`?',
      options: [
        'Redirections evaluate left-to-right: `2>&1` points FD 2 to the terminal (where FD 1 still points), and only THEN is FD 1 redirected to `build.log`. Use `> build.log 2>&1` instead.',
        '`2>&1` merges stderr into stdin, not stdout.',
        'Bash never allows stderr to be redirected to files.',
        '`>` overwrites `2>&1` unless `tee` is used.'
      ],
      answer: 0,
      because: 'Order matters: `> build.log 2>&1` (or `&> build.log` in Bash) first sends stdout to the file, then duplicates stderr to that same file descriptor.'
    },
    {
      id: 'q-lnx-109',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Packages',
      command: 'dpkg / rpm',
      difficulty: 'core',
      q: 'You see an unfamiliar binary `/usr/sbin/tcpdump` and want to know which installed package owns it on Debian/Ubuntu vs RHEL/Fedora. Which commands answer this?',
      options: [
        '`dpkg -S /usr/sbin/tcpdump` (Debian/Ubuntu) and `rpm -qf /usr/sbin/tcpdump` (RHEL/Fedora)',
        '`apt-get owner /usr/sbin/tcpdump` and `dnf check /usr/sbin/tcpdump`',
        '`which -p /usr/sbin/tcpdump` on both distros',
        '`ldd /usr/sbin/tcpdump` on both distros'
      ],
      answer: 0,
      because: '`dpkg -S <path>` and `rpm -qf <path>` query the local package database to identify which package installed a specific file.'
    },
    {
      id: 'q-lnx-110',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Packages',
      command: 'apt-mark hold',
      difficulty: 'exam',
      q: 'After pinning a critical database package on Ubuntu/Debian to avoid an unwanted major upgrade during `apt upgrade`, which command holds `postgresql-16` at its current version?',
      options: [
        'sudo apt-mark hold postgresql-16',
        'sudo dpkg --lock postgresql-16',
        'sudo apt freeze postgresql-16',
        'sudo chmod -w /usr/lib/postgresql'
      ],
      answer: 0,
      because: '`apt-mark hold <pkg>` marks a package as held back from automated upgrades (`apt-mark unhold` releases it).'
    },
    {
      id: 'q-lnx-111',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Security',
      command: 'restorecon',
      difficulty: 'exam',
      q: 'On a RHEL/Rocky Linux server with SELinux in `Enforcing` mode, you moved (`mv`) `/root/index.html` into `/var/www/html/index.html`, and Apache returns `403 Forbidden` despite `0644` permissions. Why, and what fixes it?',
      options: [
        '`mv` preserved the source SELinux type (`admin_home_t`) instead of `httpd_sys_content_t`; run `sudo restorecon -v /var/www/html/index.html`.',
        '`mv` stripped the sticky bit from `/var/www/html`.',
        'Apache requires `chmod 777` when SELinux is enforcing.',
        'You must disable SELinux permanently in `/etc/selinux/config`.'
      ],
      answer: 0,
      because: '`mv` keeps the original file’s SELinux security context, whereas `cp` inherits the destination directory’s default type. `restorecon -Rv /var/www/html` restores the policy-defined context cleanly.'
    },
    {
      id: 'q-lnx-112',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Security',
      command: 'setsebool',
      difficulty: 'exam',
      q: 'On an SELinux-enforcing host, Apache/Nginx needs permission to initiate outbound proxy connections to a backend app on localhost/LAN (`httpd_can_network_connect`). Which command enables and persists that boolean?',
      options: [
        'sudo setsebool -P httpd_can_network_connect on',
        'sudo semanage port -a httpd_can_network_connect',
        'sudo sestatus --allow httpd_can_network_connect',
        'sudo chcon -t on httpd_can_network_connect'
      ],
      answer: 0,
      because: '`setsebool -P <boolean> on` flips the SELinux policy boolean at runtime AND persists (`-P`) it across reboots.'
    },
    {
      id: 'q-lnx-113',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Security',
      command: 'fail2ban-client',
      difficulty: 'core',
      q: 'A colleague’s workstation IP (`203.0.113.55`) got banned by Fail2Ban’s `sshd` jail after typos. How do you check the jail status and unban that IP safely?',
      options: [
        '`sudo fail2ban-client status sshd` and `sudo fail2ban-client set sshd unbanip 203.0.113.55`',
        '`sudo systemctl stop fail2ban` permanently',
        '`sudo iptables -F` to flush every firewall chain',
        '`sudo truncate -s 0 /var/log/auth.log`'
      ],
      answer: 0,
      because: '`fail2ban-client set <jail> unbanip <ip>` removes just that client’s ban without taking down protection for other attackers.'
    },
    {
      id: 'q-lnx-114',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: '[[ ... ]]',
      difficulty: 'exam',
      q: 'In a Bash script, why is `if [[ -n "$VAR" && "$VAR" == prod* ]]; then` safer than `[ -n $VAR -a $VAR = prod* ]`?',
      options: [
        '`[[ ... ]]` does not perform word splitting or pathname expansion on unquoted variables and supports `&&` and pattern matching cleanly.',
        '`[[ ... ]]` executes the test in a background subshell.',
        '`[ ... ]` cannot compare strings in Bash.',
        '`[[ ... ]]` automatically exports `$VAR` to child processes.'
      ],
      answer: 0,
      because: 'Bash’s `[[ ... ]]` keyword handles empty variables, spaces, `&&`/`||`, and glob/regex (`=~`) matching without word-splitting surprises.'
    },
    {
      id: 'q-lnx-115',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'xargs -0',
      difficulty: 'exam',
      q: 'Running `find /srv/uploads -name "*.log" | xargs rm` fails on filenames containing spaces like `app error.log`. Which pair of flags fixes this reliably for spaces and special characters?',
      options: [
        'find /srv/uploads -name "*.log" -print0 | xargs -0 rm',
        'find /srv/uploads -name "*.log" -q | xargs -s rm',
        'find /srv/uploads -name "*.log" | xargs -n 1 rm',
        'find /srv/uploads -name "*.log" -esc | xargs rm'
      ],
      answer: 0,
      because: '`-print0` separates filenames with NUL (`\\0`) bytes instead of spaces/newlines, and `xargs -0` splits strictly on NUL bytes.'
    },
    {
      id: 'q-lnx-116',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: 'env',
      difficulty: 'core',
      q: 'Why do portable scripts often start with `#!/usr/bin/env bash` or `#!/usr/bin/env python3` instead of hardcoding `#!/usr/local/bin/python3`?',
      options: [
        '`env` resolves the interpreter dynamically along the user’s `$PATH` (such as an active virtual environment or differing distro paths).',
        '`env` runs the script inside an encrypted sandbox.',
        '`env` converts Python code into Bash automatically.',
        '`env` gives the script root privileges.'
      ],
      answer: 0,
      because: 'Using `#!/usr/bin/env <interpreter>` looks up the interpreter in `$PATH`, adapting cleanly across distributions and virtual environments.'
    },
    {
      id: 'q-lnx-117',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Packages',
      command: 'dnf',
      difficulty: 'core',
      q: 'On RHEL/Rocky/AlmaLinux, you see an `Unknown command` error for `semanage` and want to install whichever package provides `/usr/sbin/semanage`. Which command finds and installs it?',
      options: [
        'sudo dnf provides /usr/sbin/semanage (then install the matching package, `policycoreutils-python-utils`)',
        'sudo dnf search semanage --bin',
        'sudo rpm -ivh /usr/sbin/semanage',
        'sudo yum update kernel'
      ],
      answer: 0,
      because: '`dnf provides <path-or-command>` queries repository file lists to identify the exact package providing a missing binary.'
    },
    {
      id: 'q-lnx-118',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Text Processing',
      command: 'cut / tr',
      difficulty: 'core',
      q: 'You have a file `paths.txt` with multiple consecutive spaces between columns (`10.0.1.5     web01`). Why does `tr -s " " | cut -d" " -f2` return `web01` while plain `cut -d" " -f2` returns an empty string?',
      options: [
        '`cut` treats every single space as a delimiter, so repeated spaces create empty fields; `tr -s " "` squeezes repeated spaces into one first.',
        '`cut` only supports tab delimiters unless `tr` is used.',
        '`tr -s` sorts the file alphabetically.',
        '`cut -f2` skips line 1 without `tr`.'
      ],
      answer: 0,
      because: '`cut` splits strictly on each delimiter occurrence (`awk \'{print $2}\'` handles arbitrary whitespace natively, or squeeze spaces first with `tr -s " "`).'
    },
    {
      id: 'q-lnx-119',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Security',
      command: 'sha256sum',
      difficulty: 'core',
      q: 'You download `installer.tar.gz` and `SHA256SUMS` from a vendor mirror. Which command verifies the downloaded archive against the checksum file?',
      options: [
        'sha256sum -c --ignore-missing SHA256SUMS',
        'sha256sum -w installer.tar.gz SHA256SUMS',
        'md5sum -v installer.tar.gz',
        'gpg --sum SHA256SUMS'
      ],
      answer: 0,
      because: '`sha256sum -c <checksum-file>` validates the hashes listed in the file (`--ignore-missing` skips other artifacts in the checksum file that you didn’t download).'
    },
    {
      id: 'q-lnx-120',
      domain: '6.0 Shell Scripting, Text, Packages & Security',
      topic: 'Scripting',
      command: 'tee',
      difficulty: 'core',
      q: 'Why does `sudo echo "10.0.0.5 db" >> /etc/hosts` fail with `Permission denied`, and what is the clean fix?',
      options: [
        'The shell opens `/etc/hosts` for `>>` *before* `sudo` runs `echo`; use `echo "10.0.0.5 db" | sudo tee -a /etc/hosts >/dev/null`.',
        '`echo` ignores `sudo` on files under `/etc`.',
        '`>>` creates a binary file; use `>` instead.',
        '`/etc/hosts` must be edited only with `usermod`.'
      ],
      answer: 0,
      because: 'Output redirection (`>>`) is handled by the unprivileged parent shell, not by `sudo`. Piping into `sudo tee -a <file>` performs the file open and append under root privileges.'
    }
  ];

  const api = { DOMAINS, QUESTIONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.LINUX_QUIZ_BANK = api;
})(typeof window !== 'undefined' ? window : globalThis);
