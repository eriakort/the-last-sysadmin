// Topic guide notes for the Linux Sysadmin workspace.
// Format: see topic-guide.js. Every source link was opened and checked when the note was written.
(function (g) {
  'use strict';
  const MAN = (sec, name) => ({ title: `${name}(${sec}) manual page`, url: `https://man7.org/linux/man-pages/man${sec}/${name}.${sec}.html` });
  const UBU = (sec, name) => ({ title: `${name}(${sec}) manual page (Ubuntu)`, url: `https://manpages.ubuntu.com/manpages/noble/man${sec}/${name}.${sec}.html` });
  const T = [
  // ---------------- Getting around ----------------
  {
    id: 'lx-shell', group: 'Getting around', title: 'The shell, users and the prompt',
    summary: 'Who you are, where you are, and how a command line is read.',
    keywords: ['shell', 'bash', 'terminal', 'prompt', 'whoami', 'pwd', 'command', 'argument', 'option', 'flag', 'man', '--help'],
    what: [
      'The shell (here, Bash) reads the line you type, runs the program it names, and shows its output. Every command runs **as a user** and **from a directory**, and both decide what it can see and change.'
    ],
    how: [
      '- `whoami` prints your user name; `id` adds your user ID and groups.',
      '- `pwd` prints the current (working) directory.',
      '- A command line is split into words: the command, then options (`-l`, `--all`) and arguments (files, names). `ls -l /etc` runs `ls` with option `-l` and argument `/etc`.',
      '- `man ls` opens the manual; `ls --help` prints a short summary for most GNU tools.',
      '- The prompt often ends in `$` for a normal user and `#` for root.'
    ],
    steps: [
      '```',
      'whoami',
      'pwd',
      'id',
      'man ls      # press q to quit',
      '```'
    ],
    why: [
      'Most mistakes on a server come from running the right command as the wrong user or in the wrong directory. Checking both first is a habit worth building.'
    ],
    pitfalls: [
      'Options are case-sensitive: `-r` and `-R` can mean different things.',
      'A relative path depends on `pwd`; the same command does different things in different directories.',
      'Being root (`#`) means no permission check will stop a mistake.'
    ],
    related: ['lx-paths', 'lx-sudo', 'lx-shell-env'],
    links: ['id:bearings'],
    sources: [{ title: 'GNU Bash Reference Manual', url: 'https://www.gnu.org/software/bash/manual/bash.html' }, MAN(1, 'whoami')]
  },
  {
    id: 'lx-paths', group: 'Getting around', title: 'Paths and the filesystem layout',
    summary: 'Absolute and relative paths, cd and ls, and where Linux keeps things (/etc, /var, /home).',
    keywords: ['path', 'absolute path', 'relative path', 'cd', 'ls', 'ls -la', 'directory', 'folder', 'home', '~', '..', 'hidden file', 'filesystem hierarchy', '/etc', '/var', '/srv', '/var/log'],
    what: [
      'Every file has a **path**. An **absolute** path starts at the root `/` (`/etc/ssh/sshd_config`) and means the same thing from anywhere. A **relative** path starts from the current directory (`logs/app.log`).'
    ],
    how: [
      '- `.` is the current directory, `..` its parent, `~` your home directory.',
      '- `cd DIR` changes directory; `cd` alone goes home; `cd -` goes back.',
      '- `ls` lists a directory; `-l` long format (permissions, owner, size, date); `-a` includes hidden files (names starting with `.`); `-h` human-readable sizes.',
      'Common locations: `/etc` configuration; `/var/log` logs; `/home/USER` users\u2019 files; `/srv` data served by this machine; `/tmp` temporary files; `/usr/bin` programs; `/proc` live kernel and process information.'
    ],
    steps: [
      '```',
      'cd /srv/halcyon',
      'ls -la',
      'cat README          # relative to /srv/halcyon',
      'cat /srv/halcyon/README   # absolute: works from anywhere',
      '```'
    ],
    why: [
      'Scripts, cron jobs and services do not start in your directory, so they need absolute paths. Knowing the layout tells you where to look for a config or a log without searching.'
    ],
    pitfalls: [
      'Paths and names are case-sensitive: `Readme` is not `README`.',
      'Spaces in names need quotes: `cat "my file.txt"`.',
      '`ls` hides dot-files; use `ls -a` when something seems missing.'
    ],
    related: ['lx-shell', 'lx-files', 'lx-find-disk'],
    links: ['id:readme', 'id:config', 'id:grad-find'],
    sources: [MAN(7, 'hier'), MAN(1, 'ls')]
  },
  {
    id: 'lx-reading-files', group: 'Getting around', title: 'Reading files: cat, less, head and tail',
    summary: 'Look inside a file without changing it, including following a log live.',
    keywords: ['cat', 'less', 'more', 'head', 'tail', 'tail -f', 'tail -n', 'read file', 'view file', 'log file', 'follow'],
    what: [
      'Several small tools show a file\u2019s contents without editing it. Which one you pick depends on how big the file is and which part you need.'
    ],
    how: [
      '- `cat FILE` prints the whole file (fine for short files).',
      '- `less FILE` pages through it: Space/b to move, `/word` to search, `q` to quit.',
      '- `head -n 20 FILE` shows the first 20 lines; `tail -n 20 FILE` the last 20.',
      '- `tail -f FILE` keeps printing new lines as they are added (Ctrl+C to stop), ideal for watching a log.'
    ],
    steps: [
      '```',
      'head -n 5 /srv/halcyon/README',
      'tail -n 50 /var/log/syslog',
      'sudo tail -f /var/log/auth.log',
      '```'
    ],
    why: [
      'Reading before changing is the first rule of an unfamiliar system: notes, configs and logs tell you what the previous admin did.'
    ],
    pitfalls: [
      '`cat` on a huge log floods the terminal; use `less` or `tail`.',
      'Some logs are readable only by root or the `adm` group; use `sudo`.',
      'Binary files print garbage; check with `file NAME` first.'
    ],
    related: ['lx-grep', 'lx-paths', 'lx-redirection'],
    links: ['id:handover', 'id:readme'],
    sources: [MAN(1, 'less'), MAN(1, 'tail')]
  },
  {
    id: 'lx-files', group: 'Getting around', title: 'Creating, copying, moving and deleting files',
    summary: 'mkdir, cp, mv and rm, and the options that keep you safe.',
    keywords: ['mkdir', 'mkdir -p', 'cp', 'cp -a', 'cp -p', 'mv', 'rename', 'rm', 'rm -r', 'rmdir', 'touch', 'copy', 'move', 'delete', 'remove', 'preserve'],
    what: [
      'The basic file operations: make directories, copy, move or rename, and delete.'
    ],
    how: [
      '- `mkdir DIR`; `mkdir -p a/b/c` creates parents as needed and does not complain if they exist.',
      '- `cp SRC DEST` copies; `-r` copies directories; `-p` preserves mode, ownership and timestamps; `-a` (archive) preserves everything and copies recursively.',
      '- `mv SRC DEST` moves or renames (same filesystem: instant, it only changes the name).',
      '- `rm FILE` deletes; `rm -r DIR` deletes a directory tree. There is no recycle bin.',
      '- `touch FILE` creates an empty file or updates its timestamp.'
    ],
    steps: [
      '```',
      'mkdir -p ~/incident/quarantine',
      'cp -p /var/log/app.log ~/incident/     # keep the original timestamps',
      'mv /tmp/sync_out.sh ~/incident/quarantine/',
      'rm -i old.tmp                           # asks before deleting',
      '```'
    ],
    why: [
      'Evidence and backups are only useful if copying did not change them; `-p`/`-a` keep the timestamps an investigation depends on.'
    ],
    pitfalls: [
      '`rm -rf` with a wrong or empty variable can delete far more than intended; double-check the path.',
      '`cp` without `-p` gives the copy a new timestamp and your ownership.',
      '`mv` onto an existing file name overwrites it silently; `-i` asks first.'
    ],
    related: ['lx-paths', 'lx-find-disk', 'lx-permissions'],
    links: ['ch:1'],
    sources: [MAN(1, 'cp'), MAN(1, 'mv'), MAN(1, 'rm')]
  },
  {
    id: 'lx-find-disk', group: 'Getting around', title: 'Finding files and disk usage: find, du and df',
    summary: 'Find files by name, size or age, and find out what is filling the disk.',
    keywords: ['find', 'du', 'df', 'df -h', 'du -sh', 'disk full', 'disk space', 'no space left', 'large files', 'mtime', '-delete', '-name', '-size', 'core dump'],
    what: [
      '`df` reports how full each **filesystem** is. `du` reports how much space **files and directories** use. `find` locates files by name, size, age, owner or type.'
    ],
    how: [
      '- `df -h` lists filesystems with sizes in K/M/G; check the `Use%` and `Mounted on` columns.',
      '- `du -sh DIR/*` gives the total size of each item in DIR; sort it with `| sort -h`.',
      '- `find / -name "core*"` by name; `-size +100M` bigger than 100 MiB; `-mtime +7` modified more than 7 days ago; `-type f` files only.',
      '- `find ... -delete` deletes what it matches. Run without `-delete` first to see the list.'
    ],
    steps: [
      '```',
      'df -h',
      'sudo du -sh /var/* | sort -h',
      'sudo find /var -type f -size +100M',
      'sudo find /tmp/sessions -type f -mtime +7 -print     # check, then add -delete',
      '```'
    ],
    why: [
      'A full disk stops logging, databases and deployments. `df` tells you which filesystem; `du` and `find` tell you what to remove.'
    ],
    pitfalls: [
      'When `df` says full but `du` cannot find the space, a deleted file is probably still open (see the deleted-but-open topic).',
      'When `df -h` shows space but writes fail, check inodes with `df -i`.',
      '`find` options are order-sensitive: put `-delete` last.'
    ],
    related: ['lx-deleted-open', 'lx-inodes', 'lx-files'],
    links: ['id:cores', 'id:grad-find', 'id:ph-df', 'id:ph-du', 'id:in-du', 'id:in-clean', 'id:obs-disk'],
    sources: [MAN(1, 'find'), MAN(1, 'du'), MAN(1, 'df')]
  },
  {
    id: 'lx-timestamps', group: 'Getting around', title: 'File timestamps and stat',
    summary: 'When was a file last modified or changed? stat shows every timestamp.',
    keywords: ['stat', 'timestamp', 'mtime', 'ctime', 'atime', 'modified', 'ls -l time', 'date', 'when', 'time of death'],
    what: [
      'Every file records times: **modification** (contents last written, mtime), **change** (metadata such as permissions last changed, ctime) and **access** (last read, atime).'
    ],
    how: [
      '- `ls -l` shows the modification time.',
      '- `stat FILE` shows all of them with seconds and time zone, plus size, owner and permissions.',
      '- `ls -lt` sorts by modification time, newest first.',
      '- `date` shows the current time and time zone.'
    ],
    steps: [
      '```',
      'stat /var/crash/core.1123',
      'ls -lt /var/log | head',
      '```'
    ],
    why: [
      'In an incident, timestamps build the timeline: when a crash file appeared, when a config was edited, when a script was dropped.'
    ],
    pitfalls: [
      'Copying without `-p` resets the copy\u2019s modification time.',
      'Many systems mount filesystems with relaxed access-time updates, so atime may be approximate.',
      'Check the time zone before comparing with log lines.'
    ],
    related: ['lx-files', 'lx-logs-auth'],
    links: ['id:crashtime'],
    sources: [MAN(1, 'stat')]
  },
  // ---------------- Working with text ----------------
  {
    id: 'lx-grep', group: 'Working with text', title: 'Searching text with grep',
    summary: 'Find the lines that match a word or pattern, count them, or invert the match.',
    keywords: ['grep', 'grep -c', 'grep -i', 'grep -v', 'grep -r', 'grep -E', 'search', 'pattern', 'regex', 'match', 'count errors', 'error lines'],
    what: [
      '`grep PATTERN FILE` prints every line that contains the pattern. It is the quickest way to find the relevant lines in a large log or config.'
    ],
    how: [
      '- `-c` counts matching lines; `-i` ignores case; `-v` shows lines that do **not** match; `-n` adds line numbers; `-r` searches a directory tree.',
      '- `-E` enables extended regular expressions: `grep -E "ERROR|FATAL"`.',
      '- Regular expression basics: `^` start of line, `$` end, `.` any character, `[0-9]` a digit, `*` zero or more of the previous item.',
      '- Quote the pattern so the shell does not interpret it.'
    ],
    steps: [
      '```',
      'grep -c ERROR /var/log/halcyon/app.log',
      'grep -n "listen" /etc/halcyon/app.conf',
      'sudo grep "Failed password" /var/log/auth.log',
      'grep -v "^#" /etc/ssh/sshd_config | grep -v "^$"    # config without comments and blank lines',
      '```'
    ],
    why: [
      'Logs answer most incident questions, but only if you can pull out the few relevant lines from thousands.'
    ],
    pitfalls: [
      '`grep -c` counts lines, not occurrences; a line with two matches counts once.',
      'Without quotes, `grep error log*` lets the shell expand the wildcard first.',
      'A dot in a pattern matches any character; escape it (`\\.`) to match a literal dot, e.g. in IP addresses.'
    ],
    related: ['lx-pipelines', 'lx-text-tools', 'lx-reading-files'],
    links: ['id:errors', 'id:rootcause', 'id:inc-grep', 'id:tw-range', 'id:grad-log'],
    sources: [{ title: 'GNU grep manual', url: 'https://www.gnu.org/software/grep/manual/grep.html' }]
  },
  {
    id: 'lx-pipelines', group: 'Working with text', title: 'Pipelines: sort, uniq, cut, wc and head',
    summary: 'Chain small tools with | to answer questions such as “which IP made the most requests?”.',
    keywords: ['pipe', 'pipeline', '|', 'sort', 'sort -n', 'sort -rn', 'uniq', 'uniq -c', 'cut', 'cut -d', 'wc', 'wc -l', 'head', 'top ip', 'count', 'unique', 'most common'],
    what: [
      'A pipe (`|`) sends one command\u2019s output into the next command\u2019s input. Combining small tools this way turns a raw log into an answer.'
    ],
    how: [
      '- `cut -d" " -f1` keeps field 1 of each line, splitting on spaces (`-d,` for CSV).',
      '- `sort` orders lines; `sort -n` numerically; `-r` reverses.',
      '- `uniq -c` collapses **adjacent** identical lines and counts them, which is why it almost always follows `sort`.',
      '- `wc -l` counts lines; `head -n 5` keeps the first five.',
      'The classic "top talkers" pattern: extract a field → sort → count → sort by count → take the top.'
    ],
    steps: [
      '```',
      "cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head -n 5   # busiest client IPs",
      "cut -d' ' -f1 access.log | sort -u | wc -l                       # number of distinct IPs",
      "awk '{print $9}' access.log | sort | uniq -c                     # status code counts",
      '```'
    ],
    why: [
      'You rarely have a log analysis tool on a broken server, but you always have these. A one-line pipeline answers in seconds.'
    ],
    pitfalls: [
      '`uniq` without `sort` only merges neighbours and gives wrong counts.',
      '`sort` without `-n` sorts numbers as text (10 before 9).',
      'Several spaces in a row create empty fields for `cut`; `awk` splits on runs of whitespace instead.'
    ],
    related: ['lx-grep', 'lx-text-tools', 'lx-redirection'],
    links: ['id:topip', 'id:path', 'id:status-codes', 'id:top-endpoint', 'id:unique-ips'],
    sources: [MAN(1, 'sort'), MAN(1, 'uniq'), MAN(1, 'cut')]
  },
  {
    id: 'lx-redirection', group: 'Working with text', title: 'Redirection: >, >>, 2> and tee',
    summary: 'Save command output to files, append to them, and keep errors separate.',
    keywords: ['redirect', 'redirection', '>', '>>', '2>', '2>&1', 'tee', 'stdout', 'stderr', 'stdin', 'save output', 'append', 'overwrite', 'echo', 'printf'],
    what: [
      'Every command has three streams: standard input (0), standard output (1) and standard error (2). Redirection sends them to files instead of the screen.'
    ],
    how: [
      '- `cmd > file` writes output to `file`, **replacing** its contents.',
      '- `cmd >> file` **appends**.',
      '- `cmd 2> errors.txt` sends error messages to a file; `cmd > all.txt 2>&1` sends both.',
      '- `cmd | tee file` shows output and saves it; `tee -a` appends.',
      '- `echo "text" >> notes.txt` adds a line to a file.',
      'Redirection is done by your shell, with your permissions. `sudo echo x > /etc/file` fails because the redirect is not run by sudo; use `echo x | sudo tee /etc/file`.'
    ],
    steps: [
      '```',
      "grep 'Failed password' /var/log/auth.log > ~/incident/evidence.txt",
      'echo "Blocked 203.0.113.77 at 09:40" >> ~/handover.txt',
      'echo "net.ipv4.ip_forward = 0" | sudo tee /etc/sysctl.d/99-local.conf',
      '```'
    ],
    why: [
      'Saving evidence, writing handover notes and building config files from the shell all depend on redirection. Mixing up `>` and `>>` is how notes get lost.'
    ],
    pitfalls: [
      '`>` truncates the file immediately, even if the command then fails.',
      '`sort file > file` empties the file before sort reads it; write to a new file.',
      'Errors still appear on screen with `>` alone; that is stderr.'
    ],
    related: ['lx-pipelines', 'lx-reading-files'],
    links: ['id:evidence', 'id:handover', 'id:grad-signoff', 'id:cap-signoff'],
    sources: [{ title: 'GNU Bash manual: Redirections', url: 'https://www.gnu.org/software/bash/manual/html_node/Redirections.html' }, MAN(1, 'tee')]
  },
  {
    id: 'lx-text-tools', group: 'Working with text', title: 'awk, sed, column and nl',
    summary: 'Pick fields with conditions, rewrite text with capture groups, align columns and number lines.',
    keywords: ['awk', 'sed', 'sed -E', 'sed -i', 'substitute', 's///', 'capture group', 'column', 'column -t', 'nl', 'field', 'regex', 'extended regex'],
    what: [
      '`awk` processes text by fields and conditions; `sed` edits text as a stream (most often search and replace); `column -t` aligns output into a table; `nl` numbers lines.'
    ],
    how: [
      '- awk splits each line on whitespace into `$1`, `$2`, …; `$0` is the whole line and `NF` the number of fields. `awk \'$9 >= 500 {print $1, $7}\'` prints fields 1 and 7 of lines whose field 9 is at least 500.',
      '- sed `s/old/new/` replaces the first match on each line; `g` at the end replaces all. With `-E`, parentheses capture groups that you reuse as `\\1`, `\\2`: `sed -E \'s/([0-9]+)-([0-9]+)/\\2-\\1/\'` swaps two numbers.',
      '- `sed -i` edits a file in place (GNU sed; `-i.bak` keeps a backup).',
      '- `column -t` lines up whitespace-separated columns; `-s,` uses commas as the separator.',
      '- `nl FILE` numbers non-empty lines; `nl -ba` numbers all lines.'
    ],
    steps: [
      '```',
      "awk '$9 >= 500' access.log | wc -l",
      "sed -E 's/^([^ ]+) .*\"GET ([^ ]+).*/\\2 \\1/' access.log | head",
      "column -t -s, inventory.csv",
      'nl -ba deploy.sh',
      '```'
    ],
    why: [
      'Logs and configs are text. These tools let you reshape them into exactly the report you need, without copying data into a spreadsheet.'
    ],
    pitfalls: [
      'Use single quotes around awk and sed programs so the shell leaves `$1` and backslashes alone.',
      'Basic sed needs `\\(` `\\)` for groups; with `-E` plain parentheses work.',
      'Test a `sed -i` command without `-i` first.'
    ],
    related: ['lx-grep', 'lx-pipelines'],
    links: ['ch:20'],
    sources: [{ title: 'GNU Awk User\u2019s Guide', url: 'https://www.gnu.org/software/gawk/manual/gawk.html' }, { title: 'GNU sed manual', url: 'https://www.gnu.org/software/sed/manual/sed.html' }, MAN(1, 'column')]
  },
  // ---------------- Users and permissions ----------------
  {
    id: 'lx-users', group: 'Users and permissions', title: 'Users, groups and login shells',
    summary: 'Who has an account, which groups they are in, and which accounts can log in.',
    keywords: ['user', 'users', 'group', 'groups', 'useradd', 'adduser', 'usermod', 'userdel', 'gpasswd', 'id', 'passwd file', '/etc/passwd', '/etc/group', 'login shell', 'nologin', 'getent', 'uid', 'uid 0', 'service account'],
    what: [
      'Linux accounts are listed in `/etc/passwd` (one line per user) and groups in `/etc/group`. Each account has a user ID (UID), a primary group, supplementary groups, a home directory and a **login shell**.'
    ],
    how: [
      '- A `/etc/passwd` line is `name:x:UID:GID:comment:home:shell`. The password hash itself is in `/etc/shadow`, readable only by root.',
      '- UID 0 is root. Any other account with UID 0 is also root, which is why it is a classic sign of compromise.',
      '- Accounts whose shell is `/usr/sbin/nologin` or `/bin/false` cannot log in interactively. System and service accounts use this.',
      '- `getent passwd NAME` and `id NAME` show an account; `groups NAME` shows its groups.',
      '- `useradd -m -s /bin/bash NAME` creates a user with a home directory; `usermod -aG GROUP NAME` **adds** a supplementary group (`-a` matters: without it the list is replaced); `gpasswd -d NAME GROUP` removes one; `usermod -s SHELL NAME` changes the shell; `userdel -r NAME` deletes the account and its home.'
    ],
    steps: [
      '```',
      "grep -v -E 'nologin|false$' /etc/passwd     # accounts that can log in",
      "awk -F: '$3 == 0' /etc/passwd               # every UID-0 account",
      'sudo useradd -m -s /bin/bash sam',
      'sudo usermod -aG sudo sam',
      'id sam',
      '```'
    ],
    why: [
      'Access reviews, onboarding and offboarding are routine admin work, and an unexpected account or group membership is often the first clue in a security incident.'
    ],
    pitfalls: [
      '`usermod -G` without `-a` removes every group you did not list.',
      'Group changes apply to new logins; an existing session keeps its old groups.',
      'Do not edit `/etc/passwd` by hand while others might; use the tools (or `vipw`).'
    ],
    related: ['lx-sudo', 'lx-account-lock', 'lx-permissions', 'lx-compromise'],
    links: ['id:shells', 'id:nh-create', 'id:nh-verify', 'id:nh-audit', 'id:grad-user', 'id:cap-user', 'id:co-uid0'],
    sources: [MAN(5, 'passwd'), MAN(8, 'useradd'), MAN(8, 'usermod')]
  },
  {
    id: 'lx-sudo', group: 'Users and permissions', title: 'sudo and administrator rights',
    summary: 'Run single commands as root, and control who may do so.',
    keywords: ['sudo', 'sudoers', 'visudo', 'root', 'admin rights', 'sudo group', 'wheel', 'privilege', 'su', 'permission denied', 'elevate'],
    what: [
      '`sudo COMMAND` runs one command as root (or another user) after checking a policy, and logs it. It replaces logging in as root.'
    ],
    how: [
      'The policy is in `/etc/sudoers` and files in `/etc/sudoers.d/`. On Debian and Ubuntu, members of the `sudo` group may run any command (on Red Hat-family systems the group is usually `wheel`).',
      'Edit the policy only with `visudo`, which checks the syntax before saving; a broken sudoers file can lock everyone out of sudo.',
      'Every sudo command is logged (on Debian/Ubuntu in `/var/log/auth.log`) with the user, terminal and `COMMAND=`, which is how you can find who did what.'
    ],
    steps: [
      '```',
      'sudo usermod -aG sudo sam     # grant: add to the sudo group',
      'sudo -l -U sam                # what may sam run?',
      'sudo gpasswd -d dana sudo     # revoke',
      "sudo grep 'COMMAND=' /var/log/auth.log | tail",
      '```'
    ],
    why: [
      'Least privilege: people work as themselves and raise privileges only for the command that needs it, leaving an audit trail.'
    ],
    pitfalls: [
      '`sudo cmd > /root/file` fails: the redirect runs as you. Use `| sudo tee`.',
      'Removing someone from the sudo group does not end sessions they already have open.',
      'Granting `ALL` to a service account gives anyone who compromises it root.'
    ],
    related: ['lx-users', 'lx-logs-auth', 'lx-account-lock'],
    links: ['id:nh-sudo', 'id:removed', 'id:lockout', 'id:auth'],
    sources: [{ title: 'sudoers manual (sudo project)', url: 'https://www.sudo.ws/docs/man/sudoers.man/' }, { title: 'visudo manual (sudo project)', url: 'https://www.sudo.ws/docs/man/visudo.man/' }]
  },
  {
    id: 'lx-permissions', group: 'Users and permissions', title: 'File permissions and ownership: chmod and chown',
    summary: 'What rwx means for files and directories, octal modes like 755 and 600, and changing owners.',
    keywords: ['chmod', 'chown', 'chgrp', 'permission', 'permissions', 'rwx', 'read write execute', 'octal', '755', '644', '700', '600', 'owner', 'group', 'others', 'permission denied', 'ls -l', 'executable'],
    what: [
      'Each file has an **owner**, a **group** and three sets of permissions: for the owner (u), the group (g) and everyone else (o). Each set says whether they may **read (r)**, **write (w)** and **execute (x)**.'
    ],
    how: [
      '`ls -l` shows them as `-rwxr-x---`: type, then owner, group, others.',
      'For a **directory**, r lets you list names, w lets you create and delete entries, x lets you enter it and reach files inside.',
      'Octal modes add up r=4, w=2, x=1 per set: `755` = rwx r-x r-x, `644` = rw- r-- r--, `700` = rwx --- ---, `600` = rw- --- ---.',
      '- `chmod 700 ~/incident` sets an exact mode; `chmod u+x script.sh` / `chmod a-x file` add or remove one bit.',
      '- `chown user:group file` changes owner and group (root only for changing the owner); `-R` applies to a whole tree.'
    ],
    steps: [
      '```',
      'chmod 700 ~/incident',
      'chmod a-x ~/incident/quarantine/sync_out.sh',
      'sudo chown root:root ~/incident/quarantine/sync_out.sh',
      'ls -l ~/incident/quarantine/',
      '```'
    ],
    why: [
      'Permissions decide who can read evidence and secrets, change configs, or run a script. Most "permission denied" errors and many security problems come down to these three triplets.'
    ],
    pitfalls: [
      '`chmod -R 777` "fixes" errors by giving everyone full access; never use it on a server.',
      'Removing x from a directory stops access to everything inside, even readable files.',
      'SSH refuses private keys and `authorized_keys` files that others can read or write.'
    ],
    related: ['lx-special-perms', 'lx-users', 'lx-ssh'],
    links: ['id:private', 'id:defuse', 'id:ownership', 'id:run-script', 'id:perm-key'],
    sources: [MAN(1, 'chmod'), MAN(1, 'chown')]
  },
  {
    id: 'lx-special-perms', group: 'Users and permissions', title: 'umask, setuid, setgid, sticky bit and ACLs',
    summary: 'Default permissions for new files, the special bits, and giving one extra person access.',
    keywords: ['umask', 'setuid', 'suid', 'setgid', 'sgid', 'sticky bit', 'acl', 'setfacl', 'getfacl', '4755', '2775', 'shared directory', 'find -perm', 'special permissions'],
    what: [
      'Beyond rwx there are tools for defaults and special cases: **umask** sets the default permissions of new files; **setuid/setgid** change who a program runs as or which group new files get; the **sticky bit** protects files in shared directories; **ACLs** grant access to specific extra users or groups.'
    ],
    how: [
      '- **umask** removes bits from the default (666 for files, 777 for directories): umask `022` gives 644 files and 755 directories; `077` gives 600 and 700. Set it in the shell or a profile file.',
      '- **setuid** (4000, shown `s` in the owner x position): the program runs as the file\u2019s owner. `passwd` uses it to edit `/etc/shadow`. Unexpected setuid-root files are a security risk; list them with `find / -perm -4000 -type f`.',
      '- **setgid on a directory** (2000): new files inside get the directory\u2019s group, so a team shares one group: `chmod 2775 /srv/shared`.',
      '- **sticky bit** (1000, `t`): in a shared directory such as `/tmp`, only a file\u2019s owner can delete it.',
      '- **ACLs**: `setfacl -m u:priya:r file` gives one user read access without changing the group; `getfacl file` shows the entries; `ls -l` shows a `+` after the mode.'
    ],
    steps: [
      '```',
      'umask 027',
      'sudo find / -perm -4000 -type f 2>/dev/null',
      'sudo chgrp ops /srv/shared && sudo chmod 2775 /srv/shared',
      'setfacl -m u:priya:r ~/incident/report.txt && getfacl ~/incident/report.txt',
      '```'
    ],
    why: [
      'They solve real problems (team folders, one-off access, safe defaults) without loosening permissions for everyone, and setuid auditing is a standard hardening step.'
    ],
    pitfalls: [
      'umask only affects files created afterwards.',
      'An ACL mask can limit what an ACL entry actually grants; read `getfacl` output carefully.',
      'Setuid is ignored on shell scripts by Linux; it matters for binaries.'
    ],
    related: ['lx-permissions', 'lx-compromise'],
    links: ['ch:24'],
    sources: [MAN(1, 'setfacl'), MAN(2, 'umask'), MAN(7, 'inode')]
  },
  {
    id: 'lx-account-lock', group: 'Users and permissions', title: 'Closing an account safely',
    summary: 'Stop someone logging in without destroying the evidence: shells, locks, groups and keys.',
    keywords: ['lock account', 'disable user', 'offboarding', 'nologin', 'usermod -L', 'passwd -l', 'chage', 'expire', 'userdel', 'departed', 'leaver', 'authorized_keys'],
    what: [
      'Offboarding means removing every way an account can get in or act, while keeping its files and logs for as long as you need them.'
    ],
    how: [
      'Ways in, and how to close each:',
      '- interactive login: set the shell to `/usr/sbin/nologin` (`usermod -s`);',
      '- password: lock it with `usermod -L` or `passwd -l` (this does not stop SSH keys);',
      '- SSH keys: remove or rename `~USER/.ssh/authorized_keys`;',
      '- privileges: remove from `sudo` and other groups (`gpasswd -d`);',
      '- scheduled jobs: check `crontab -l -u USER` and system cron/timers;',
      '- running sessions and processes: `who`, `ps -u USER`, then end them.',
      '`chage -E 0 USER` expires the account entirely. `userdel` removes it; add `-r` only once you no longer need its home directory.'
    ],
    steps: [
      '```',
      'sudo gpasswd -d jmorrow sudo',
      'sudo usermod -s /usr/sbin/nologin jmorrow',
      'sudo usermod -L jmorrow',
      'getent passwd jmorrow',
      '```'
    ],
    why: [
      'A departed admin\u2019s account, or an attacker\u2019s, is a standing way back in. Locking it methodically closes all routes; deleting too early can destroy evidence.'
    ],
    pitfalls: [
      'Locking the password alone leaves SSH-key logins working.',
      'Changing the shell does not stop non-interactive uses such as some file transfers or cron jobs.',
      'Removing a group does not affect sessions already open.'
    ],
    related: ['lx-users', 'lx-sudo', 'lx-ssh', 'lx-compromise'],
    links: ['id:lockout', 'id:nh-lock', 'id:co-lock'],
    sources: [MAN(8, 'usermod'), MAN(1, 'chage')]
  },
  {
    id: 'lx-logs-auth', group: 'Users and permissions', title: 'Login history and the authentication log',
    summary: 'Who logged in, from where and when: auth.log, last, who and w.',
    keywords: ['auth.log', '/var/log/auth.log', 'secure', 'last', 'lastb', 'lastlog', 'who', 'w', 'login', 'ssh login', 'failed password', 'accepted', 'session', 'logged in'],
    what: [
      'Linux records logins and privilege changes. On Debian and Ubuntu, `/var/log/auth.log` holds SSH, sudo and account messages (Red Hat-family systems use `/var/log/secure`). Separate binary records feed `last` and `who`.'
    ],
    how: [
      '- `who` and `w` list current sessions; `w` also shows what each user is running and the load average.',
      '- `last` lists past logins and reboots (most recent first); `lastb` lists failed ones (root only).',
      '- In auth.log, SSH logs lines such as `Accepted publickey for USER from IP` and `Failed password for USER from IP`; sudo logs `COMMAND=`.',
      'On systems using the systemd journal only, `journalctl -u ssh` (the unit name varies: `ssh` or `sshd`) shows the same SSH messages.'
    ],
    steps: [
      '```',
      'w',
      'last -n 10',
      "sudo grep 'Accepted' /var/log/auth.log | tail -n 5",
      "sudo grep 'jmorrow' /var/log/auth.log",
      '```'
    ],
    why: [
      'Answering "who has been on this machine, from where, and what did they do?" is the core of any access review or incident.'
    ],
    pitfalls: [
      'Logs rotate: older entries are in `auth.log.1` or compressed `.gz` files (`zgrep` reads those).',
      'An attacker with root can edit local logs; central logging is stronger evidence.',
      'Time stamps are in the server\u2019s time zone.'
    ],
    related: ['lx-sudo', 'lx-grep', 'lx-journal', 'lx-compromise'],
    links: ['id:auth', 'id:removed', 'id:co-w', 'id:connected'],
    sources: [MAN(1, 'last'), MAN(1, 'w')]
  },
  // ---------------- Processes and services ----------------
  {
    id: 'lx-processes', group: 'Processes and services', title: 'Processes: ps, top and process states',
    summary: 'See what is running, who runs it, and which process is using the CPU or memory.',
    keywords: ['process', 'processes', 'ps', 'ps aux', 'top', 'htop', 'pid', 'cpu', 'memory', 'runaway process', 'pgrep', 'state', 'zombie', 'D state', 'uninterruptible'],
    what: [
      'Every running program is a **process** with a process ID (PID), an owner, a parent, a state, and CPU and memory usage.'
    ],
    how: [
      '- `ps aux` lists all processes with user, PID, %CPU, %MEM, state (STAT) and command.',
      '- `ps aux --sort=-%cpu | head` shows the top CPU users; `--sort=-%mem` the top memory users.',
      '- `top` updates live; press `P` to sort by CPU, `M` by memory, `q` to quit.',
      '- `pgrep -a NAME` finds processes by name.',
      'States in STAT: `R` running, `S` sleeping (waiting for an event), `D` uninterruptible sleep (usually waiting on disk I/O), `Z` zombie (finished, not yet collected by its parent), `T` stopped.'
    ],
    steps: [
      '```',
      'ps aux --sort=-%cpu | head -n 5',
      'pgrep -a batch',
      'top',
      '```'
    ],
    why: [
      '"The server is slow" becomes concrete once you know which process uses what. Unknown processes owned by unexpected users are also a classic compromise sign.'
    ],
    pitfalls: [
      'A process can be renamed to look harmless; check its user, parent and executable (`ls -l /proc/PID/exe`).',
      'Zombies use no CPU; killing them does nothing (their parent must collect them).',
      'Many processes in `D` state point at storage, not CPU.'
    ],
    related: ['lx-signals', 'lx-load', 'lx-memory'],
    links: ['id:survey', 'id:hog', 'id:perf-hog', 'id:co-proc', 'id:gl-proc'],
    sources: [MAN(1, 'ps'), MAN(1, 'top')]
  },
  {
    id: 'lx-signals', group: 'Processes and services', title: 'Signals: kill, SIGTERM, SIGKILL and SIGHUP',
    summary: 'Ask a process to stop, force it, or tell it to reload its configuration.',
    keywords: ['kill', 'kill -9', 'killall', 'pkill', 'signal', 'sigterm', 'sigkill', 'sighup', 'sigint', 'reload', 'stop process', 'terminate'],
    what: [
      'A **signal** is a message to a process. `kill` sends one; the name is historical, because many signals do not end the process.'
    ],
    how: [
      '- `kill PID` sends **SIGTERM** (15): "please exit". The process can clean up, close files and exit.',
      '- `kill -9 PID` sends **SIGKILL**: the kernel ends it immediately; it cannot clean up or refuse.',
      '- `kill -HUP PID` sends **SIGHUP**: many daemons treat it as "reload your configuration" without restarting.',
      '- Ctrl+C sends SIGINT to the foreground program.',
      '- `pkill NAME` / `killall NAME` signal processes by name.',
      'Try SIGTERM first and use SIGKILL only if the process does not exit.'
    ],
    steps: [
      '```',
      'kill 4242',
      'sleep 2; ps -p 4242 || echo gone',
      'kill -9 4242                 # only if it is still there',
      'sudo kill -HUP $(pgrep -o nginx)   # reload',
      '```'
    ],
    why: [
      'Stopping the right process the right way avoids corrupt files and lets services reload changes without downtime.'
    ],
    pitfalls: [
      'Killing a process that systemd manages may just get it restarted; use `systemctl stop` for services.',
      'SIGKILL skips cleanup: lock files, temporary files and half-written data can be left behind.',
      '`pkill` matches by pattern; check with `pgrep -a` first.'
    ],
    related: ['lx-processes', 'lx-systemd', 'lx-lsof'],
    links: ['id:kill', 'id:perf-kill', 'id:co-kill', 'id:sig-hup', 'id:sig-still'],
    sources: [MAN(1, 'kill'), MAN(7, 'signal')]
  },
  {
    id: 'lx-nice', group: 'Processes and services', title: 'Priorities: nice and renice',
    summary: 'Let background work yield the CPU to the services that matter.',
    keywords: ['nice', 'renice', 'niceness', 'priority', 'ni', 'cpu priority', 'background job', 'ionice'],
    what: [
      'The **niceness** of a process (−20 to 19) tells the scheduler how much CPU to give it when the CPU is busy. Higher is "nicer": it gets less. The default is 0.'
    ],
    how: [
      '- `nice -n 10 COMMAND` starts a command with niceness 10.',
      '- `renice -n 10 -p PID` changes a running process.',
      '- Normal users can only raise niceness (make processes nicer); lowering it, giving more priority, needs root.',
      '- `ps -o pid,ni,cmd -p PID` or the `NI` column in `top` shows it.',
      'Niceness only matters when processes compete for CPU; on an idle CPU, a nice process still runs at full speed.'
    ],
    steps: [
      '```',
      'sudo renice -n 10 -p 812',
      'ps -o pid,ni,comm -p 812',
      'nice -n 15 tar czf /backup/www.tar.gz /var/www',
      '```'
    ],
    why: [
      'Reports, backups and batch jobs can be slowed down slightly so the web service keeps responding, without stopping them.'
    ],
    pitfalls: [
      'Niceness does not limit disk I/O; `ionice` handles that.',
      'Niceness does not cap memory use.',
      'A process\u2019s children inherit its niceness.'
    ],
    related: ['lx-processes', 'lx-load'],
    links: ['id:perf-renice'],
    sources: [MAN(1, 'renice'), MAN(1, 'nice')]
  },
  {
    id: 'lx-systemd', group: 'Processes and services', title: 'Services with systemctl',
    summary: 'Start, stop, restart and enable services, and read their status.',
    keywords: ['systemd', 'systemctl', 'service', 'unit', 'start', 'stop', 'restart', 'reload', 'enable', 'disable', 'status', 'is-active', 'is-enabled', 'failed', 'boot', 'daemon'],
    what: [
      'systemd starts and supervises services. `systemctl` controls them: each service is a **unit** such as `ssh.service` or `halcyon.service`.'
    ],
    how: [
      '- `systemctl status NAME` shows whether it is active, its main PID, recent log lines and whether it is enabled.',
      '- `start`, `stop`, `restart` act now; `reload` asks it to re-read config (if it supports that).',
      '- `enable` makes it start at boot; `disable` stops that. `enable --now` enables and starts in one step.',
      '- `is-active` and `is-enabled` give one-word answers for scripts.',
      '- `systemctl --failed` lists units that failed.',
      '"Running now" and "starts at boot" are independent: a service can be started but not enabled, or enabled but stopped.'
    ],
    steps: [
      '```',
      'systemctl status halcyon',
      'sudo systemctl restart halcyon',
      'sudo systemctl enable --now fail2ban',
      'systemctl is-active halcyon && systemctl is-enabled halcyon',
      '```'
    ],
    why: [
      'Restarting and checking services is routine, and forgetting `enable` is the classic reason a fix disappears after a reboot.'
    ],
    pitfalls: [
      'After editing a unit file, run `systemctl daemon-reload` before restarting.',
      'A restart that "succeeds" can still fail a second later; check `status` or the journal.',
      'Some tools need a restart, not a reload, to pick up a change.'
    ],
    related: ['lx-journal', 'lx-units-timers', 'lx-incident'],
    links: ['id:enable', 'id:f2b-enable', 'id:ssh-restart', 'id:inc-status', 'id:inc-restart', 'id:oom-status', 'id:oom-fix', 'id:deploy', 'id:ph-fix'],
    sources: [{ title: 'systemctl manual (systemd)', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemctl.html' }]
  },
  {
    id: 'lx-journal', group: 'Processes and services', title: 'Reading logs with journalctl',
    summary: 'The systemd journal: one service\u2019s logs, this boot, errors only, or since a time.',
    keywords: ['journalctl', 'journal', 'journald', 'logs', 'service logs', 'journalctl -u', '-b', '-p err', '--since', '-f', 'why did it die', 'crash'],
    what: [
      'systemd collects log messages from services and the kernel into the **journal**. `journalctl` reads and filters it.'
    ],
    how: [
      '- `journalctl -u NAME` shows one unit\u2019s logs; add `-e` to jump to the end or `-n 50` for the last 50 lines.',
      '- `-b` limits to the current boot (`-b -1` the previous one).',
      '- `-p err` shows only errors and worse.',
      '- `--since "10 min ago"` or `--since "2026-12-14 08:00"` limits by time.',
      '- `-f` follows new messages; `-k` shows kernel messages.',
      'Service exit reasons appear here: "Main process exited, code=exited, status=1/FAILURE", or a kill by the OOM killer.'
    ],
    steps: [
      '```',
      'journalctl -u halcyon -n 30 --no-pager',
      'journalctl -u halcyon --since "1 hour ago" -p warning',
      'journalctl -k -b | grep -i oom',
      '```'
    ],
    why: [
      'When a service fails, its last log lines usually say why: a config error, a port already in use, a missing file, or a kill.'
    ],
    pitfalls: [
      'Reading other services\u2019 logs may need `sudo` or membership of the `adm`/`systemd-journal` group.',
      'If the journal is not persistent, logs from before a reboot are gone.',
      'The real error is often a few lines above the "failed" line.'
    ],
    related: ['lx-systemd', 'lx-incident', 'lx-oom'],
    links: ['id:inc-journal', 'id:oom-journal'],
    sources: [{ title: 'journalctl manual (systemd)', url: 'https://www.freedesktop.org/software/systemd/man/latest/journalctl.html' }]
  },
  {
    id: 'lx-units-timers', group: 'Processes and services', title: 'Writing systemd service and timer units',
    summary: 'Run your own script as a service, and schedule it with a timer instead of cron.',
    keywords: ['unit file', 'service unit', 'timer', 'timer unit', 'oncalendar', 'daemon-reload', 'list-timers', 'execstart', 'type=oneshot', '/etc/systemd/system', 'wantedby', 'persistent'],
    what: [
      'A **service unit** tells systemd how to run a program. A **timer unit** starts a service on a schedule. Together they replace a cron job, with logging, dependencies and status built in.'
    ],
    how: [
      'Your own units go in `/etc/systemd/system/`. A one-shot backup service:',
      '```',
      '# /etc/systemd/system/backup.service',
      '[Unit]',
      'Description=Nightly backup',
      '',
      '[Service]',
      'Type=oneshot',
      'ExecStart=/usr/local/bin/backup.sh',
      '```',
      'and its timer (same name, `.timer`):',
      '```',
      '# /etc/systemd/system/backup.timer',
      '[Timer]',
      'OnCalendar=*-*-* 02:00:00',
      'Persistent=true',
      '',
      '[Install]',
      'WantedBy=timers.target',
      '```',
      '`Persistent=true` makes a job that was missed (for example because the machine was off) run as soon as the timer is active again. `systemd-analyze calendar "*-*-* 02:00:00"` shows when an expression next fires.'
    ],
    steps: [
      '```',
      'sudo systemctl daemon-reload',
      'sudo systemctl enable --now backup.timer',
      'systemctl list-timers',
      'journalctl -u backup.service',
      '```'
    ],
    why: [
      'Timers log every run in the journal, show the next and last run in `list-timers`, and can depend on other units: a scheduled job you can actually see.'
    ],
    pitfalls: [
      'Enable the **timer**, not the service, for scheduled jobs.',
      'Forgetting `daemon-reload` after creating or editing units means systemd still uses the old version.',
      '`ExecStart` needs an absolute path; there is no shell, so pipes and `>` need `bash -c` or a script.'
    ],
    related: ['lx-systemd', 'lx-cron', 'lx-scripting'],
    links: ['ch:11', 'id:dr-timer', 'id:cap-unit', 'id:grad-timer'],
    sources: [{ title: 'systemd.timer manual', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html' }, { title: 'systemd.service manual', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html' }]
  },
  {
    id: 'lx-cron', group: 'Processes and services', title: 'Scheduling with cron',
    summary: 'The five time fields, user crontabs and /etc/cron.d, and how to find every scheduled job.',
    keywords: ['cron', 'crontab', 'crontab -e', 'crontab -l', 'crontab -r', '/etc/cron.d', 'schedule', 'scheduled job', 'every 5 minutes', '*/5', 'nightly', 'persistence'],
    what: [
      'cron runs commands on a schedule. Each user can have a **crontab**; system jobs live in `/etc/crontab` and `/etc/cron.d/`.'
    ],
    how: [
      'A crontab line has five time fields, then the command:',
      '```',
      '# min hour day-of-month month day-of-week  command',
      '0 2 * * *      /usr/local/bin/backup.sh        # every day at 02:00',
      '*/5 * * * *    /home/rookie/health.sh          # every 5 minutes',
      '```',
      'Files in `/etc/cron.d/` and `/etc/crontab` have a **sixth field, the user**, before the command: `0 3 * * * root /usr/local/bin/clean.sh`.',
      '- `crontab -l` lists yours; `crontab -e` edits; `crontab -r` deletes it; root uses `-u USER` for someone else\u2019s.',
      '- `crontab FILE` installs a file as your crontab, replacing the current one.'
    ],
    steps: [
      '```',
      'sudo crontab -l -u halcyon',
      'ls -l /etc/cron.d/ && cat /etc/cron.d/*',
      '(crontab -l 2>/dev/null; echo "*/5 * * * * /home/rookie/health.sh") | crontab -',
      '```'
    ],
    why: [
      'Backups, clean-ups and reports run from cron on many servers, and attackers use it to come back after a reboot. Knowing every place a job can hide is part of every audit.'
    ],
    pitfalls: [
      'cron runs with a minimal environment and `PATH`; use absolute paths in commands.',
      'A `%` in a crontab command means newline unless escaped as `\\%` (common with `date +%F`).',
      'Forgetting the user field in `/etc/cron.d/` files breaks the job.'
    ],
    related: ['lx-units-timers', 'lx-scripting', 'lx-compromise'],
    links: ['id:schedule', 'id:unschedule', 'id:schedule-backup', 'id:drop-cron', 'id:obs-schedule', 'id:in-prevent', 'id:co-cron'],
    sources: [MAN(5, 'crontab'), MAN(1, 'crontab')]
  },
// ---------------- Networking ----------------
  {
    id: 'lx-sockets', group: 'Networking', title: 'Open ports and connections: ss',
    summary: 'Which services listen on which ports, and who is connected right now.',
    keywords: ['ss', 'ss -tlnp', 'netstat', 'port', 'ports', 'listening', 'listen', 'open ports', 'connections', 'established', 'socket', 'tcp', 'udp', '0.0.0.0', '127.0.0.1', 'nc', 'netcat'],
    what: [
      '`ss` lists network sockets: which programs **listen** for connections on which ports, and which connections are **established**. It replaces the older `netstat`.'
    ],
    how: [
      '- `ss -tlnp`: TCP (`-t`), listening (`-l`), numeric ports (`-n`), with the owning process (`-p`, needs root to see other users’ processes). Add `-u` for UDP.',
      '- `ss -tn state established` lists current connections with local and peer addresses.',
      '- The local address shows **where** a service listens: `0.0.0.0:22` or `[::]:22` means all interfaces (reachable from the network); `127.0.0.1:5432` means this machine only.',
      '- `nc -zv HOST PORT` tests whether a TCP port answers from where you are.'
    ],
    steps: [
      '```',
      'sudo ss -tlnp',
      'ss -tn state established',
      'nc -zv db.internal 5432',
      '```'
    ],
    why: [
      'Every listening port is something an attacker can try. An audit starts by listing them and asking, for each one, "should this be reachable, and from where?"'
    ],
    pitfalls: [
      'Without `sudo`, the process column is empty for services you do not own.',
      'A port listening on `127.0.0.1` is not reachable from other machines, even with the firewall open.',
      'A listening port can still be blocked by the firewall; test from outside too.'
    ],
    related: ['lx-firewall', 'lx-ip-curl', 'lx-lsof'],
    links: ['id:listening', 'id:connected', 'id:audit', 'id:inc-listen', 'id:net-nc'],
    sources: [MAN(8, 'ss')]
  },
  {
    id: 'lx-ip-curl', group: 'Networking', title: 'Addresses, routes and HTTP checks: ip and curl',
    summary: 'Find the server’s own address and gateway, and check that a web service answers.',
    keywords: ['ip', 'ip addr', 'ip a', 'ip route', 'ifconfig', 'address', 'ipv4', 'interface', 'eth0', 'gateway', 'default route', 'curl', 'health check', 'http status', 'localhost'],
    what: [
      '`ip` shows and changes network configuration: interfaces, addresses and routes. `curl` makes HTTP requests from the command line.'
    ],
    how: [
      '- `ip addr show` (short `ip a`) lists interfaces; `inet` lines are IPv4 addresses with their prefix (`10.0.2.15/24`), `inet6` lines IPv6.',
      '- `ip route` lists routes; `default via 10.0.2.1` is the default gateway.',
      '- `curl http://localhost:8080` fetches a page; `-I` shows only the response headers; `-s -o /dev/null -w "%{http_code}"` prints only the status code; `-f` makes curl exit non-zero on HTTP errors.'
    ],
    steps: [
      '```',
      'ip -4 addr show eth0',
      'ip route',
      'curl -sI http://localhost:8080 | head -n 1',
      'curl -s -o /dev/null -w "%{http_code}\\n" http://localhost:8080/health',
      '```'
    ],
    why: [
      '"Is it up?" is answered by actually requesting the service, not by seeing that a process exists. Knowing the address and gateway is the first step of any network diagnosis.'
    ],
    pitfalls: [
      '`ifconfig` is deprecated on most distributions and may not be installed.',
      'A 200 from `localhost` does not prove the service is reachable from outside (firewall, listen address).',
      'Changes made with `ip` are temporary; permanent configuration lives in the distribution’s network config.'
    ],
    related: ['lx-sockets', 'lx-dns', 'lx-firewall'],
    links: ['id:address', 'id:alive'],
    sources: [MAN(8, 'ip-address'), { title: 'curl man page', url: 'https://curl.se/docs/manpage.html' }]
  },
  {
    id: 'lx-firewall', group: 'Networking', title: 'Host firewall with ufw',
    summary: 'Allow the ports you need, deny an attacker, and turn the firewall on without locking yourself out.',
    keywords: ['firewall', 'ufw', 'ufw allow', 'ufw deny', 'ufw enable', 'ufw status', 'block ip', 'iptables', 'nftables', 'deny from', 'default deny'],
    what: [
      '`ufw` (Uncomplicated Firewall) is Ubuntu’s front end to the kernel packet filter. It turns simple rules such as "allow SSH" or "deny this address" into firewall rules.'
    ],
    how: [
      '- `ufw status verbose` shows whether it is active, the default policies and the rules.',
      '- `ufw allow 22/tcp` (or `ufw allow OpenSSH`) opens a port; `ufw allow from 10.9.0.0/24 to any port 22` limits it to a network.',
      '- `ufw deny from 203.0.113.77` blocks an address. Rules are checked in order; `ufw insert 1 deny from IP` puts a block before existing allow rules.',
      '- `ufw enable` activates the firewall and makes it start at boot. The default policy is to deny incoming connections that no rule allows.',
      '- `ufw status numbered` and `ufw delete N` remove a rule.'
    ],
    steps: [
      '```',
      'sudo ufw allow OpenSSH          # before enabling, or you may cut your own SSH session',
      'sudo ufw allow 8080/tcp',
      'sudo ufw deny from 203.0.113.77',
      'sudo ufw enable',
      'sudo ufw status verbose',
      '```'
    ],
    why: [
      'A host firewall limits the damage of a service listening where it should not, and lets you block an attacking address in seconds.'
    ],
    pitfalls: [
      'Enabling ufw over SSH without an SSH allow rule can lock you out.',
      'Rule order matters: a deny added after an allow for the same traffic never matches; use `insert`.',
      'ufw manages its own rules; mixing it with hand-written iptables/nftables rules is confusing.'
    ],
    related: ['lx-sockets', 'lx-ssh', 'lx-compromise'],
    links: ['id:block', 'id:enable-fw', 'id:grad-fw', 'id:cap-fw', 'id:co-lock'],
    sources: [UBU(8, 'ufw'), { title: 'Ubuntu Server documentation: Firewall', url: 'https://ubuntu.com/server/docs/how-to/security/firewalls/' }]
  },
  {
    id: 'lx-dns', group: 'Networking', title: 'Name resolution: dig, host, /etc/hosts and getent',
    summary: 'How a name becomes an address, why dig and the system can disagree, and how to check each.',
    keywords: ['dns', 'dig', 'host', 'nslookup', 'getent hosts', '/etc/hosts', 'resolv.conf', 'nsswitch', 'resolve', 'name resolution', 'reverse lookup', 'ptr', 'a record'],
    what: [
      'Programs turn host names into addresses through the system resolver, which can consult `/etc/hosts`, DNS servers and other sources, in the order set in `/etc/nsswitch.conf`.'
    ],
    how: [
      '- `dig NAME` asks DNS directly and shows the answer and which server replied; `dig +short NAME` just the addresses; `dig -x IP` a reverse (PTR) lookup.',
      '- `host NAME` / `host IP` is a shorter DNS query.',
      '- `/etc/hosts` maps names to addresses locally, one line per address: `10.0.5.20  db.internal db`.',
      '- `getent hosts NAME` resolves the way normal programs do (following nsswitch), so it **includes `/etc/hosts`**, which `dig` does not.',
      '- `/etc/resolv.conf` lists the DNS servers (on many systems it points at a local stub resolver such as systemd-resolved).'
    ],
    steps: [
      '```',
      'dig +short api.example.com',
      'dig -x 203.0.113.77 +short',
      'echo "10.0.5.20  db.internal" | sudo tee -a /etc/hosts',
      'getent hosts db.internal',
      '```'
    ],
    why: [
      '"It works with dig but not in the app" (or the reverse) usually means `/etc/hosts` or the resolver order differs from what DNS says. Checking each layer finds it.'
    ],
    pitfalls: [
      '`dig` and `host` ignore `/etc/hosts`; use `getent` to test what applications see.',
      'Stale `/etc/hosts` entries silently override DNS.',
      'DNS answers are cached; a change can take until the TTL expires to appear.'
    ],
    related: ['lx-ip-curl', 'lx-sockets'],
    links: ['ch:21'],
    sources: [UBU(1, 'dig'), MAN(5, 'hosts'), MAN(5, 'nsswitch.conf'), MAN(1, 'getent')]
  },
  // ---------------- Storage ----------------
  {
    id: 'lx-mounts', group: 'Storage', title: 'Disks, filesystems and mounting: lsblk, mkfs, mount and fstab',
    summary: 'Find a new disk, put a filesystem on it, mount it, and make it come back after a reboot.',
    keywords: ['disk', 'lsblk', 'blkid', 'mkfs', 'mkfs.ext4', 'mount', 'umount', 'fstab', '/etc/fstab', 'uuid', 'mountpoint', 'mount -a', 'findmnt', 'partition', 'filesystem', 'ext4', 'xfs'],
    what: [
      'A new disk is just a block device (`/dev/sdb`). To store files you create a **filesystem** on it and **mount** it on a directory; `/etc/fstab` makes the mount permanent.'
    ],
    how: [
      '1. `lsblk` lists disks and partitions with sizes and mount points; an unused disk has no mount point.',
      '2. `mkfs.ext4 /dev/sdb` creates an ext4 filesystem. **This erases the device.**',
      '3. `mkdir -p /data` creates the mount point; `mount /dev/sdb /data` attaches it.',
      '4. In `/etc/fstab`, identify the filesystem by UUID (from `blkid`), because device names can change between boots:',
      '```',
      'UUID=3f2a...  /data  ext4  defaults  0  2',
      '```',
      '5. `mount -a` mounts everything in fstab; if it reports no error, the line is valid and will work at boot. `findmnt /data` confirms.'
    ],
    steps: [
      '```',
      'lsblk',
      'sudo mkfs.ext4 /dev/sdb',
      'sudo mkdir -p /data && sudo mount /dev/sdb /data',
      'sudo blkid /dev/sdb',
      'echo "UUID=<uuid>  /data  ext4  defaults  0  2" | sudo tee -a /etc/fstab',
      'sudo umount /data && sudo mount -a && findmnt /data',
      '```'
    ],
    why: [
      'Adding storage is routine, and a broken fstab line can stop a server from booting normally. Testing with `mount -a` before rebooting avoids that.'
    ],
    pitfalls: [
      'Running `mkfs` on the wrong device destroys its data; check `lsblk` twice.',
      'Mounting over a non-empty directory hides its existing files until you unmount.',
      'For non-essential disks, the `nofail` option lets the system boot even if the disk is missing.'
    ],
    related: ['lx-lvm', 'lx-find-disk'],
    links: ['ch:6', 'id:lvm-mount'],
    sources: [MAN(8, 'lsblk'), MAN(8, 'mount'), MAN(5, 'fstab')]
  },
  {
    id: 'lx-lvm', group: 'Storage', title: 'LVM: physical volumes, volume groups and logical volumes',
    summary: 'Pool disks together and carve flexible volumes that can grow later.',
    keywords: ['lvm', 'pvcreate', 'vgcreate', 'lvcreate', 'pvs', 'vgs', 'lvs', 'lvextend', 'resize2fs', 'physical volume', 'volume group', 'logical volume', '/dev/mapper'],
    what: [
      'The Logical Volume Manager adds a layer between disks and filesystems, so volumes are not tied to one disk’s size.'
    ],
    how: [
      '- A **physical volume (PV)** is a disk or partition prepared for LVM: `pvcreate /dev/sdc`.',
      '- A **volume group (VG)** pools one or more PVs: `vgcreate data_vg /dev/sdc`.',
      '- A **logical volume (LV)** is carved from a VG and used like a disk: `lvcreate -n app_lv -L 5G data_vg` creates `/dev/data_vg/app_lv`.',
      '- `pvs`, `vgs` and `lvs` summarise each layer.',
      'Later, `lvextend -r -L +5G /dev/data_vg/app_lv` grows the volume and (with `-r`) its filesystem; adding a disk to the VG with `vgextend` adds space.'
    ],
    steps: [
      '```',
      'sudo pvcreate /dev/sdc',
      'sudo vgcreate data_vg /dev/sdc',
      'sudo lvcreate -n app_lv -L 5G data_vg',
      'sudo mkfs.ext4 /dev/data_vg/app_lv',
      'sudo mount /dev/data_vg/app_lv /srv/app',
      '```'
    ],
    why: [
      'Storage needs change. With LVM you can grow a filesystem online or move it to a new disk, instead of repartitioning and copying.'
    ],
    pitfalls: [
      '`pvcreate` on a disk with data destroys it.',
      'Growing the LV does not grow the filesystem unless you use `-r` or resize it yourself.',
      'Shrinking filesystems is risky and not supported by every filesystem (XFS cannot shrink).'
    ],
    related: ['lx-mounts'],
    links: ['ch:25'],
    sources: [MAN(8, 'lvm'), MAN(8, 'lvcreate')]
  },
  // ---------------- Backups and packages ----------------
  {
    id: 'lx-archives', group: 'Backups and packages', title: 'Backups with tar and gzip',
    summary: 'Create, list and restore archives, and why a backup is not proven until it restores.',
    keywords: ['tar', 'tar czf', 'tar tzf', 'tar xzf', 'gzip', 'gunzip', 'zcat', 'archive', 'backup', 'restore', 'compress', 'tarball', '.tar.gz', '-C'],
    what: [
      '`tar` bundles files and directories into one archive file; with `z` it compresses it with gzip. `gzip` compresses a single file.'
    ],
    how: [
      '- `tar czf backup.tar.gz /etc/halcyon` **c**reates a g**z**ipped archive in the **f**ile named next.',
      '- `tar tzf backup.tar.gz` lis**t**s the contents without extracting.',
      '- `tar xzf backup.tar.gz -C /tmp/restore` e**x**tracts into a chosen directory.',
      '- GNU tar strips the leading `/` when creating, so entries are stored as `etc/halcyon/...` and extract relative to `-C`.',
      '- `gzip FILE` replaces FILE with `FILE.gz` (`-k` keeps the original); `gunzip` reverses it; `zcat` and `zgrep` read compressed files directly.'
    ],
    steps: [
      '```',
      'sudo tar czf /backup/halcyon-$(date +%F).tar.gz /etc/halcyon',
      'tar tzf /backup/halcyon-2026-12-14.tar.gz | head',
      'mkdir -p /tmp/restore && tar xzf /backup/halcyon-2026-12-14.tar.gz -C /tmp/restore',
      'diff -r /etc/halcyon /tmp/restore/etc/halcyon && echo identical',
      '```'
    ],
    why: [
      'Backups exist to be restored. Restoring to a separate place and comparing is the only proof that the archive contains what you think.'
    ],
    pitfalls: [
      'Extracting into `/` overwrites live files; restore to a scratch directory first.',
      'The `f` option must be followed directly by the file name.',
      'A backup stored on the same disk is lost with the disk.'
    ],
    related: ['lx-checksums', 'lx-cron', 'lx-units-timers'],
    links: ['ch:7', 'id:dr-run', 'id:dr-restore', 'id:cap-backup', 'id:auto-backup'],
    sources: [{ title: 'GNU tar manual', url: 'https://www.gnu.org/software/tar/manual/tar.html' }, { title: 'GNU gzip manual', url: 'https://www.gnu.org/software/gzip/manual/gzip.html' }]
  },
  {
    id: 'lx-checksums', group: 'Backups and packages', title: 'Checksums: proving two files are identical',
    summary: 'sha256sum fingerprints a file; matching fingerprints mean matching contents.',
    keywords: ['checksum', 'sha256sum', 'md5sum', 'hash', 'fingerprint', 'integrity', 'verify', 'sha256sum -c', 'identical', 'compare files'],
    what: [
      'A checksum (hash) is a short fingerprint calculated from a file’s contents. Any change to the file, even one byte, gives a different SHA-256 fingerprint.'
    ],
    how: [
      '- `sha256sum FILE` prints the hash and the name.',
      '- Save hashes with `sha256sum FILES > SHA256SUMS`; later `sha256sum -c SHA256SUMS` re-checks them and prints `OK` or `FAILED` per file.',
      '- Hash the original and the restored copy; if the hashes match, the contents are identical.'
    ],
    steps: [
      '```',
      'sha256sum /etc/halcyon/app.conf',
      'sha256sum /tmp/restore/etc/halcyon/app.conf',
      'cd /etc/halcyon && sha256sum * > /root/halcyon.sha256',
      'cd /etc/halcyon && sha256sum -c /root/halcyon.sha256',
      '```'
    ],
    why: [
      'Checksums prove a restore, a download or a copied evidence file is exactly the original, and detect tampering with files that should not change.'
    ],
    pitfalls: [
      'MD5 and SHA-1 are no longer safe against deliberate tampering; use SHA-256.',
      'A matching hash proves contents, not permissions or ownership.',
      '`sha256sum -c` resolves names relative to the current directory.'
    ],
    related: ['lx-archives'],
    links: ['id:dr-sum', 'id:dr-verify'],
    sources: [MAN(1, 'sha256sum')]
  },
  {
    id: 'lx-apt', group: 'Backups and packages', title: 'Installing software with apt',
    summary: 'Refresh the package list, search, install, and check installed versions on Debian and Ubuntu.',
    keywords: ['apt', 'apt-get', 'apt update', 'apt install', 'apt search', 'apt show', 'apt upgrade', 'dpkg', 'dpkg -l', 'package', 'install', 'version', 'repository', 'fail2ban'],
    what: [
      'Debian and Ubuntu install software as **packages** from repositories. `apt` downloads them, resolves dependencies and installs them; `dpkg` is the lower-level tool that tracks what is installed.'
    ],
    how: [
      '- `apt update` refreshes the list of available packages (it installs nothing).',
      '- `apt search WORD` finds packages; `apt show NAME` describes one, including its version.',
      '- `apt install NAME` installs it and its dependencies; `apt remove NAME` uninstalls.',
      '- `apt upgrade` installs newer versions of what you have.',
      '- `dpkg -l NAME` or `apt list --installed NAME` shows what is installed and which version; `NAME --version` often works too.',
      'Many packages that contain services start and enable them on install, but always check with `systemctl`.'
    ],
    steps: [
      '```',
      'sudo apt update',
      'apt search fail2ban',
      'sudo apt install fail2ban',
      'dpkg -l fail2ban',
      'systemctl status fail2ban',
      '```'
    ],
    why: [
      'Packages bring security updates and a clean uninstall; installing from the distribution’s repositories is the safest way to add tools.'
    ],
    pitfalls: [
      'Forgetting `apt update` can install an old version or fail to find a package.',
      '`apt` prints a warning that its command-line interface is not stable for scripts; scripts traditionally use `apt-get`.',
      'Red Hat-family systems use `dnf` instead.'
    ],
    related: ['lx-systemd', 'lx-ssh'],
    links: ['ch:8'],
    sources: [UBU(8, 'apt'), MAN(1, 'dpkg')]
  },
  // ---------------- SSH and hardening ----------------
  {
    id: 'lx-ssh', group: 'SSH and hardening', title: 'Hardening SSH',
    summary: 'No root logins, keys instead of passwords, and testing the config before restarting.',
    keywords: ['ssh', 'sshd', 'sshd_config', 'permitrootlogin', 'passwordauthentication', 'pubkeyauthentication', 'sshd -t', 'hardening', 'root login', 'password login', 'brute force', 'fail2ban'],
    what: [
      'The SSH server (`sshd`) is the front door of most Linux servers. Its configuration, `/etc/ssh/sshd_config` (plus files in `/etc/ssh/sshd_config.d/` on many systems), decides who may log in and how.'
    ],
    how: [
      'Common hardening settings:',
      '- `PermitRootLogin no`: log in as yourself and use sudo instead.',
      '- `PasswordAuthentication no`: allow only key-based logins, which defeats password guessing.',
      '- `PubkeyAuthentication yes` (the default).',
      '- Optionally `AllowUsers` or `AllowGroups` to limit who may log in.',
      'After editing, test the syntax with `sudo sshd -t` (no output means OK), then restart or reload the service (`ssh` on Debian/Ubuntu, `sshd` on Red Hat-family systems).',
      'Tools such as fail2ban watch the auth log and temporarily ban addresses that fail repeatedly.'
    ],
    steps: [
      '```',
      'sudo grep -E "^(PermitRootLogin|PasswordAuthentication)" /etc/ssh/sshd_config',
      'sudo sed -i "s/^#\\?PermitRootLogin.*/PermitRootLogin no/" /etc/ssh/sshd_config',
      'sudo sshd -t && sudo systemctl restart ssh',
      '```',
      'Keep your current session open and test a new login in a second terminal before logging out.'
    ],
    why: [
      'Internet-facing SSH is attacked constantly. Disabling root and password logins removes the two most guessed targets.'
    ],
    pitfalls: [
      'Turning off passwords before your key works locks you out; test the key first.',
      'In sshd_config the **first** value found for most keywords wins, so an earlier line or an included file can override yours.',
      'Restarting with a syntax error can stop sshd; always run `sshd -t` first.'
    ],
    related: ['lx-ssh-keys', 'lx-firewall', 'lx-systemd'],
    links: ['id:ssh-root', 'id:ssh-pw', 'id:ssh-restart', 'id:f2b-enable', 'id:f2b-verify', 'id:apt-install'],
    sources: [{ title: 'sshd_config manual (OpenSSH)', url: 'https://man.openbsd.org/sshd_config' }, { title: 'sshd manual (OpenSSH)', url: 'https://man.openbsd.org/sshd' }]
  },
  {
    id: 'lx-ssh-keys', group: 'SSH and hardening', title: 'SSH keys and authorized_keys',
    summary: 'Create a key pair, install the public key, and set the permissions SSH insists on.',
    keywords: ['ssh key', 'ssh-keygen', 'ed25519', 'rsa', 'public key', 'private key', 'authorized_keys', '.ssh', 'ssh-copy-id', 'key-based login', 'passphrase', 'permissions 600'],
    what: [
      'Key-based login uses a pair: a **private key** that stays with the user, and a **public key** placed on the server in `~USER/.ssh/authorized_keys`. The server lets in whoever can prove they hold the matching private key.'
    ],
    how: [
      '- `ssh-keygen -t ed25519` creates `~/.ssh/id_ed25519` (private) and `id_ed25519.pub` (public). A passphrase protects the private key if it is copied.',
      '- Put the public key on its own line in the server’s `~/.ssh/authorized_keys` (`ssh-copy-id user@host` does this for you).',
      '- SSH checks permissions: by default (`StrictModes yes`) it refuses keys if the home directory, `~/.ssh` or `authorized_keys` can be written by others. Typical modes: `~/.ssh` 700, `authorized_keys` 600, private key 600, all owned by the user.'
    ],
    steps: [
      '```',
      'sudo mkdir -p /home/sam/.ssh',
      'sudo cp sam.pub /home/sam/.ssh/authorized_keys',
      'sudo chown -R sam:sam /home/sam/.ssh',
      'sudo chmod 700 /home/sam/.ssh && sudo chmod 600 /home/sam/.ssh/authorized_keys',
      '```'
    ],
    why: [
      'Keys are far harder to guess than passwords and can be revoked one person at a time by removing a line.'
    ],
    pitfalls: [
      'Never copy a private key to the server; only the `.pub` file goes there.',
      'Wrong ownership or a group-writable `.ssh` directory makes SSH silently ignore the key; check the server’s auth log.',
      'Removing a person’s access means removing their line from every `authorized_keys`.'
    ],
    related: ['lx-ssh', 'lx-permissions', 'lx-account-lock'],
    links: ['id:nh-key', 'id:perm-key'],
    sources: [{ title: 'ssh-keygen manual (OpenSSH)', url: 'https://man.openbsd.org/ssh-keygen' }, { title: 'sshd manual: AUTHORIZED_KEYS FILE FORMAT', url: 'https://man.openbsd.org/sshd#AUTHORIZED_KEYS_FILE_FORMAT' }]
  },
  // ---------------- Scripting and automation ----------------
  {
    id: 'lx-scripting', group: 'Scripting and automation', title: 'Shell scripts: variables, loops and safety checks',
    summary: 'Write a script, make it executable, and stop it from doing damage when something is wrong.',
    keywords: ['script', 'shell script', 'bash script', 'shebang', '#!/bin/bash', 'chmod +x', 'variable', 'quoting', 'loop', 'for loop', 'if', 'test', '[ ]', 'exit code', 'set -e', 'set -u', '$1', 'arguments', 'health check'],
    what: [
      'A shell script is a file of commands run in order. It turns a procedure you typed once into one you can repeat exactly, by hand, from cron or from a timer.'
    ],
    how: [
      '- Line 1, the shebang, picks the interpreter: `#!/bin/bash`.',
      '- `chmod +x script.sh` makes it executable; run it as `./script.sh` (or by absolute path).',
      '- Variables: `DEST=/backup` (no spaces), used as `"$DEST"`. `$1`, `$2` are arguments; `$(date +%F)` inserts a command’s output.',
      '- Loops: `for r in /srv/halcyon/releases/*; do echo "$r"; done`.',
      '- Tests: `if [ -d "$DEST" ]; then ...; fi` (`-d` directory exists, `-f` file exists, `-z` empty string). `[ ... ]` is a command; the spaces matter.',
      '- Exit codes: `exit 1` signals failure. `set -euo pipefail` near the top stops on errors, unset variables and failing pipelines.'
    ],
    steps: [
      '```',
      '#!/bin/bash',
      'set -euo pipefail',
      'DEST=/backup',
      'if [ ! -d "$DEST" ]; then',
      '  echo "no $DEST, refusing to run" >&2',
      '  exit 1',
      'fi',
      'tar czf "$DEST/halcyon-$(date +%F).tar.gz" /etc/halcyon',
      '```'
    ],
    why: [
      'Scripts make routine work consistent and reviewable, and guards such as "refuse if the target is missing" stop a small problem from becoming a large one.'
    ],
    pitfalls: [
      'Unquoted variables break on spaces and expand `*`.',
      'A script run from cron has a minimal environment; use absolute paths.',
      '`rm -rf "$DIR/"*` with an empty `DIR` targets `/`; `set -u` and a check prevent it.'
    ],
    related: ['lx-cron', 'lx-units-timers', 'lx-make'],
    links: ['ch:10', 'id:cap-script', 'id:obs-health'],
    sources: [{ title: 'GNU Bash Reference Manual', url: 'https://www.gnu.org/software/bash/manual/bash.html' }]
  },
  {
    id: 'lx-logrotate', group: 'Scripting and automation', title: 'Log rotation with logrotate',
    summary: 'Keep logs from filling the disk: rotate, compress and delete old ones on a schedule.',
    keywords: ['logrotate', 'log rotation', 'rotate', 'compress', 'daily', 'weekly', 'missingok', 'notifempty', 'postrotate', 'copytruncate', '/etc/logrotate.d', 'logrotate -f', 'logrotate -d'],
    what: [
      'logrotate renames the current log (app.log → app.log.1), optionally compresses older ones, deletes the oldest, and can tell the program to reopen its log file. It usually runs once a day from cron or a systemd timer.'
    ],
    how: [
      'Each application gets a file in `/etc/logrotate.d/`:',
      '```',
      '/var/log/halcyon/*.log {',
      '    daily',
      '    rotate 14',
      '    compress',
      '    delaycompress',
      '    missingok',
      '    notifempty',
      '    postrotate',
      '        systemctl reload halcyon >/dev/null 2>&1 || true',
      '    endscript',
      '}',
      '```',
      '`rotate 14` keeps 14 old files; `compress` gzips them; `delaycompress` leaves the newest rotated file uncompressed; `missingok` and `notifempty` skip missing or empty logs. `postrotate` runs a command so the program writes to the new file. `copytruncate` is an alternative for programs that cannot reopen logs.'
    ],
    steps: [
      '```',
      'sudo logrotate -d /etc/logrotate.d/halcyon   # dry run: show what would happen',
      'sudo logrotate -f /etc/logrotate.d/halcyon   # force a rotation now',
      'ls -l /var/log/halcyon/',
      '```'
    ],
    why: [
      'Unrotated logs grow until the disk is full. Rotation keeps recent history and bounded disk use.'
    ],
    pitfalls: [
      'Without `postrotate` (or `copytruncate`), the program keeps writing to the renamed, or even deleted, old file.',
      'A syntax error in one file can affect the run; test with `-d`.',
      'Rotation only happens when logrotate actually runs; check its timer or cron job.'
    ],
    related: ['lx-find-disk', 'lx-deleted-open', 'lx-cron'],
    links: ['id:logrotate-cfg', 'id:logrotate-run'],
    sources: [UBU(8, 'logrotate')]
  },
  {
    id: 'lx-make', group: 'Scripting and automation', title: 'Makefiles for repeatable tasks',
    summary: 'Named targets such as make backup and make deploy, with a dry run before you run.',
    keywords: ['make', 'makefile', 'target', 'recipe', 'phony', '.phony', 'make -n', 'dry run', 'dependency', 'prerequisite', 'tab'],
    what: [
      '`make` runs named **targets** defined in a `Makefile`. Originally a build tool, it is also a simple way to give a team one command per routine task.'
    ],
    how: [
      '```',
      '.PHONY: backup deploy',
      'backup:',
      '\ttar czf /backup/halcyon-$$(date +%F).tar.gz /etc/halcyon',
      'deploy: backup',
      '\techo v2.4.0 > /srv/halcyon/CURRENT',
      '\tsystemctl restart halcyon',
      '```',
      '- `target: prerequisites` then recipe lines, each starting with a **tab** (shown as `\\t` above).',
      '- `deploy: backup` means running `make deploy` runs `backup` first.',
      '- `.PHONY` marks targets that are names, not files.',
      '- `make -n TARGET` prints the commands without running them (dry run).',
      '- In a recipe, `$$` produces a literal `$` for the shell.'
    ],
    steps: [
      '```',
      'make -n deploy     # look before you run',
      'make deploy',
      '```'
    ],
    why: [
      'A Makefile documents the procedure and makes it identical every time, including the dependency "always back up before deploying".'
    ],
    pitfalls: [
      'Recipe lines must start with a tab, not spaces ("missing separator").',
      'Each recipe line runs in its own shell; `cd` on one line does not affect the next.',
      'A file named like a non-phony target makes make think it is up to date.'
    ],
    related: ['lx-scripting', 'lx-git'],
    links: ['id:auto-makefile', 'id:auto-backup', 'id:auto-deploy', 'id:auto-dry'],
    sources: [{ title: 'GNU make manual', url: 'https://www.gnu.org/software/make/manual/make.html' }]
  },
  {
    id: 'lx-timeout', group: 'Scripting and automation', title: 'Bounding slow commands with timeout',
    summary: 'Stop a command that runs too long instead of letting a script hang forever.',
    keywords: ['timeout', 'hang', 'stuck', 'slow command', 'time limit', 'exit status 124', 'kill after'],
    what: [
      '`timeout DURATION COMMAND` runs a command and sends it a signal (SIGTERM by default) if it is still running after the duration.'
    ],
    how: [
      '- Durations: `10` or `10s` seconds, `2m` minutes, `1h` hours.',
      '- If the time limit was reached, `timeout` exits with status **124**; otherwise it returns the command’s own status.',
      '- `-k 5 30 CMD` sends SIGKILL 5 seconds after the first signal if the command ignores it; `-s KILL` chooses the signal.'
    ],
    steps: [
      '```',
      'timeout 10 curl -s http://slow.internal/report > report.html',
      'if [ $? -eq 124 ]; then echo "report timed out" >&2; fi',
      '```'
    ],
    why: [
      'A health check or backup that hangs blocks everything scheduled after it. A time limit turns a hang into a clear, reportable failure.'
    ],
    pitfalls: [
      'Check `$?` immediately; the next command overwrites it.',
      'Some programs ignore SIGTERM; add `-k`.',
      'Network tools often have their own timeouts (`curl --max-time`), which can be clearer.'
    ],
    related: ['lx-signals', 'lx-scripting'],
    links: ['id:sig-timeout'],
    sources: [MAN(1, 'timeout')]
  },
  {
    id: 'lx-containers', group: 'Scripting and automation', title: 'Running containers with Docker',
    summary: 'Images, containers, ports, logs and clean-up: the commands to run and inspect a release.',
    keywords: ['docker', 'container', 'image', 'docker run', 'docker ps', 'docker logs', 'docker images', 'docker stop', 'docker rm', '-d', '-p', 'port mapping', '--name', 'restart policy'],
    what: [
      'An **image** is a packaged application with everything it needs; a **container** is a running instance of an image, isolated from the host and other containers.'
    ],
    how: [
      '- `docker images` lists local images (`REPOSITORY:TAG`).',
      '- `docker run -d --name web -p 8080:80 halcyon:2.4.0` starts a container in the background (`-d`), named `web`, publishing host port 8080 to container port 80.',
      '- `docker ps` lists running containers; `-a` includes stopped ones.',
      '- `docker logs web` shows its output; `-f` follows.',
      '- `docker stop web` stops it; `docker rm web` removes the stopped container; `docker rmi IMAGE` removes an image.'
    ],
    steps: [
      '```',
      'docker images',
      'docker run -d --name halcyon-240 -p 8080:8080 halcyon:2.4.0',
      'docker ps',
      'docker logs halcyon-240 | tail',
      'docker stop halcyon-230 && docker rm halcyon-230',
      '```'
    ],
    why: [
      'Releases shipped as images run the same on every host, and switching versions is "start the new container, stop the old one".'
    ],
    pitfalls: [
      'Two containers cannot publish the same host port; stop the old one first or use another port.',
      'Data written inside a container is lost when it is removed, unless it is on a volume.',
      'Port order is `-p HOST:CONTAINER`.'
    ],
    related: ['lx-sockets', 'lx-git'],
    links: ['ch:13'],
    sources: [{ title: 'Docker CLI reference: docker container run', url: 'https://docs.docker.com/reference/cli/docker/container/run/' }]
  },
  {
    id: 'lx-git', group: 'Scripting and automation', title: 'Git for configs and releases',
    summary: 'status, log, diff, commit and tag: track changes and mark releases.',
    keywords: ['git', 'git status', 'git log', 'git diff', 'git add', 'git commit', 'git tag', 'version control', 'release', 'commit message', 'history'],
    what: [
      'Git records snapshots of a directory (commits), so you can see what changed, review it, and go back.'
    ],
    how: [
      '- `git status` shows modified, staged and untracked files.',
      '- `git log --oneline` lists commits; `git show COMMIT` shows one.',
      '- `git diff` shows unstaged changes; `git diff --staged` what will be committed.',
      '- `git add FILE` then `git commit -m "why"` records a change.',
      '- `git tag -a v2.4.0 -m "Release 2.4.0"` names a commit as a release; `git tag` lists tags.'
    ],
    steps: [
      '```',
      'cd /srv/halcyon/config',
      'git status',
      'git diff',
      'git add app.conf && git commit -m "Raise worker count for peak season"',
      'git tag -a v2.4.0 -m "Release 2.4.0"',
      '```'
    ],
    why: [
      'Configuration under version control answers "what changed before it broke?" in one command and makes rollback trivial.'
    ],
    pitfalls: [
      'Do not commit secrets; they stay in history.',
      'Lightweight tags (`git tag NAME`) carry no message or author; annotated tags (`-a`) do.',
      'Tags are not pushed by default; `git push --tags` (or `git push origin v2.4.0`).'
    ],
    related: ['lx-make', 'lx-release'],
    links: ['ch:14', 'id:auto-tag'],
    sources: [{ title: 'Pro Git book', url: 'https://git-scm.com/book/en/v2' }, { title: 'git tag reference', url: 'https://git-scm.com/docs/git-tag' }]
  },
  {
    id: 'lx-release', group: 'Scripting and automation', title: 'Which release is live? Release directories and cutover',
    summary: 'Keep each version in its own directory, point a marker at the live one, and switch safely.',
    keywords: ['release', 'deploy', 'deployment', 'cutover', 'current', 'symlink', 'ln -s', 'readlink', 'rollback', 'version', 'releases directory', 'live version'],
    what: [
      'A common deployment layout keeps every version side by side (`releases/v2.3.1`, `releases/v2.4.0`) and records which one is live, either in a marker file (this lab uses `/srv/halcyon/CURRENT`) or as a symbolic link such as `current -> releases/v2.4.0`.'
    ],
    how: [
      '- Find the live release by reading the marker (`cat CURRENT`) or the link (`readlink current`).',
      '- Cut over by changing the marker or link, then restart or reload the service so it loads the new version.',
      '- Roll back by pointing it at the previous version and restarting again.',
      'With a symlink, `ln -sfn releases/v2.4.0 current` replaces the link in one step.'
    ],
    steps: [
      '```',
      'cat /srv/halcyon/CURRENT',
      'ls /srv/halcyon/releases/',
      'echo v2.4.0 | sudo tee /srv/halcyon/CURRENT',
      'sudo systemctl restart halcyon && systemctl is-active halcyon',
      '```'
    ],
    why: [
      'Switching a pointer is fast and reversible; copying files over a running release is neither.'
    ],
    pitfalls: [
      'The service only uses the new release after a restart or reload.',
      'Read the live release’s config, not the newest one in the directory.',
      'Keep at least the previous release until the new one is proven.'
    ],
    related: ['lx-systemd', 'lx-git', 'lx-make'],
    links: ['id:config', 'id:deploy', 'id:grad-timer', 'id:loop'],
    sources: [MAN(1, 'ln'), MAN(1, 'readlink')]
  },
  {
    id: 'lx-shell-env', group: 'Scripting and automation', title: 'Aliases, PATH and environment variables',
    summary: 'Shortcuts, where commands are found, and settings that survive logout.',
    keywords: ['alias', 'unalias', 'which', 'type', 'path', '$PATH', 'environment variable', 'export', 'env', 'printenv', '.bashrc', '.profile', 'builtin', 'source'],
    what: [
      'The shell finds commands through `PATH`, can replace words with **aliases**, and passes **environment variables** to the programs it starts. Startup files make your settings permanent.'
    ],
    how: [
      '- `alias ll="ls -la"` creates a shortcut for this shell; `unalias ll` removes it.',
      '- `type NAME` says what a name is: alias, shell builtin (such as `cd`), function or file. `which NAME` searches `PATH` for an executable file only.',
      '- `PATH` is a colon-separated list of directories searched in order.',
      '- `VAR=value` sets a shell variable; `export VAR=value` makes it an **environment** variable that child programs see. `env` or `printenv` lists them.',
      '- Interactive Bash shells read `~/.bashrc`; login shells read `~/.profile` (or `~/.bash_profile`). Put aliases in `~/.bashrc`; apply changes now with `source ~/.bashrc`.'
    ],
    steps: [
      '```',
      'echo "alias ll=\'ls -la\'" >> ~/.bashrc',
      'source ~/.bashrc',
      'type ll; type cd; which python3',
      'export APP_ENV=staging && env | grep APP_ENV',
      '```'
    ],
    why: [
      '"Command not found", the wrong version of a tool running, or a script behaving differently under cron usually come down to PATH, aliases or a missing environment variable.'
    ],
    pitfalls: [
      'Aliases are not used in non-interactive scripts.',
      'A variable set without `export` is invisible to programs you start.',
      'Putting `.` or a writable directory early in PATH lets someone plant a fake command.'
    ],
    related: ['lx-shell', 'lx-scripting'],
    links: ['ch:23'],
    sources: [{ title: 'GNU Bash Reference Manual (see “Bash Startup Files”)', url: 'https://www.gnu.org/software/bash/manual/bash.html' }, { title: 'GNU Bash manual: Aliases', url: 'https://www.gnu.org/software/bash/manual/html_node/Aliases.html' }]
  },
  // ---------------- Performance and the kernel ----------------
  {
    id: 'lx-load', group: 'Performance and the kernel', title: 'Load average, CPU and I/O wait: uptime, vmstat and iostat',
    summary: 'Is the machine busy computing, or waiting on the disk? Read load, vmstat and iostat to tell.',
    keywords: ['load average', 'uptime', 'vmstat', 'iostat', 'iowait', 'io wait', 'wa', 'cpu', 'slow', 'performance', '%util', 'disk saturated', 'r column', 'b column', 'ghost load'],
    what: [
      'The **load average** (from `uptime`, `w` or `top`) is the average number of processes that are running, waiting for a CPU, or in uninterruptible sleep, over 1, 5 and 15 minutes. On Linux it includes processes waiting on disk I/O, so a high load does not always mean a busy CPU.'
    ],
    how: [
      '- Compare the load with the number of CPUs (`nproc`): a load of 8 on 8 CPUs is fully busy; on 2 CPUs it is overloaded.',
      '- `vmstat 1 5` prints five one-second samples. In `procs`, `r` counts runnable processes and `b` those blocked in uninterruptible sleep. In `cpu`, `us`/`sy` are user/system time, `id` idle and `wa` time waiting for I/O.',
      '- High load with high `id`/`wa` and many `b` processes means **waiting on storage**, not CPU work.',
      '- `iostat -x 1` (from the sysstat package) shows per-device statistics; `%util` near 100 means the device is saturated, and `r_await`/`w_await` show how long requests wait.'
    ],
    steps: [
      '```',
      'uptime',
      'nproc',
      'vmstat 1 5',
      'iostat -x 1 3',
      "ps -eo pid,stat,comm | awk '$2 ~ /D/'     # processes in uninterruptible sleep",
      '```'
    ],
    why: [
      'Killing CPU-heavy processes does nothing when the real problem is a saturated disk. These three tools tell you which kind of busy you have before you act.'
    ],
    pitfalls: [
      'Load average is not a percentage.',
      'The first line of `vmstat` (and `iostat`) shows averages since boot; read the following lines.',
      'Processes in `D` state cannot be killed until their I/O completes.'
    ],
    related: ['lx-processes', 'lx-memory', 'lx-nice'],
    links: ['id:perf-uptime', 'id:obs-vmstat', 'id:obs-iostat', 'ch:34'],
    sources: [MAN(8, 'vmstat'), MAN(1, 'uptime'), MAN(1, 'iostat')]
  },
  {
    id: 'lx-memory', group: 'Performance and the kernel', title: 'Memory: free, available and swap',
    summary: 'Why “free” memory looks low on a healthy server, and what to watch instead.',
    keywords: ['memory', 'ram', 'free', 'free -h', 'available', 'buff/cache', 'cache', 'swap', 'out of memory', 'memory leak', 'rss'],
    what: [
      '`free -h` summarises memory and swap. Linux uses otherwise idle memory as a disk cache, so the `free` column is often small on a healthy machine; the **available** column is the estimate that matters.'
    ],
    how: [
      '- `total`, `used`, `free`, `buff/cache` and `available`: `available` estimates how much memory new work can use without swapping, counting cache that can be dropped.',
      '- **Swap** is disk space used when memory runs out; heavy swap use makes everything slow.',
      '- `ps aux --sort=-%mem | head` shows which processes use the most memory (the RSS column, in KiB).'
    ],
    steps: [
      '```',
      'free -h',
      'ps aux --sort=-%mem | head -n 5',
      'vmstat 1 5     # si/so columns: swap in and out',
      '```'
    ],
    why: [
      'Reading `free` wrongly leads to "we are out of memory" panic on a healthy server, or to missing a real leak. `available` and swap activity tell the real story.'
    ],
    pitfalls: [
      'Low `free` alone is not a problem.',
      'Swap used but not actively swapping (si/so near 0) is usually harmless.',
      'When available memory runs out, the kernel’s OOM killer ends a process (see the OOM topic).'
    ],
    related: ['lx-oom', 'lx-load', 'lx-processes'],
    links: ['id:perf-free', 'id:oom-free'],
    sources: [MAN(1, 'free'), MAN(5, 'proc_meminfo')]
  },
  {
    id: 'lx-oom', group: 'Performance and the kernel', title: 'The OOM killer',
    summary: 'When memory runs out, the kernel kills a process. How to recognise it and stop it recurring.',
    keywords: ['oom', 'oom killer', 'out of memory', 'killed process', 'oom_score', 'oom_score_adj', 'memorymax', 'keeps dying', 'service killed', 'signal 9', 'dmesg oom'],
    what: [
      'When the system runs out of memory and cannot reclaim enough, the Linux **out-of-memory (OOM) killer** picks a process, usually the one using the most memory, and kills it with SIGKILL to keep the system alive.'
    ],
    how: [
      '- The kernel logs it: `dmesg` or `journalctl -k` shows lines such as `Out of memory: Killed process 1234 (halcyon)`.',
      '- systemd reports the service as failed with result `oom-kill` (or the main process killed by signal 9) in `systemctl status` and the journal.',
      '- Each process has an `oom_score` in `/proc/PID/oom_score`; the highest is killed first. `oom_score_adj` (−1000 to 1000) biases the choice.',
      'Lasting fixes: reduce what the service uses (configuration, fix a leak), add memory, or limit the service with systemd’s `MemoryMax=` so it is contained instead of affecting the whole system.'
    ],
    steps: [
      '```',
      'systemctl status halcyon',
      'journalctl -u halcyon -n 20',
      'sudo dmesg -T | grep -i -E "out of memory|killed process"',
      'free -h',
      'sudo systemctl restart halcyon',
      '```'
    ],
    why: [
      'A service that "keeps dying" with no error in its own logs is often being killed from outside. The kernel log is where you find out.'
    ],
    pitfalls: [
      'Restarting brings the service back but not the cause; check memory before closing the incident.',
      'Setting `oom_score_adj` to −1000 everywhere just moves the kill to something else.',
      'The killed process cannot log anything itself; look in the kernel log.'
    ],
    related: ['lx-memory', 'lx-journal', 'lx-kernel'],
    links: ['ch:33'],
    sources: [MAN(5, 'proc_pid_oom_score'), { title: 'Linux kernel docs: Out Of Memory handling (mm)', url: 'https://www.kernel.org/doc/gorman/html/understand/understand016.html' }]
  },
  {
    id: 'lx-kernel', group: 'Performance and the kernel', title: 'Kernel version, settings and messages: uname, sysctl and dmesg',
    summary: 'Which kernel is running, how to read and change its tunables, and what it has logged.',
    keywords: ['kernel', 'uname', 'uname -r', 'sysctl', 'sysctl -w', '/etc/sysctl.d', 'sysctl --system', '/proc/sys', 'dmesg', 'kernel ring buffer', 'ip_forward', 'tunable'],
    what: [
      'The kernel exposes its version through `uname`, hundreds of tunable settings through `sysctl` (backed by `/proc/sys`), and its own log messages through `dmesg`.'
    ],
    how: [
      '- `uname -r` prints the kernel release; `uname -a` everything.',
      '- `sysctl NAME` reads a setting, e.g. `sysctl net.ipv4.ip_forward` (the same as `/proc/sys/net/ipv4/ip_forward`).',
      '- `sysctl -w NAME=VALUE` changes it **now**; the change is lost at reboot.',
      '- To make it permanent, put `NAME = VALUE` in a file under `/etc/sysctl.d/` (e.g. `99-local.conf`) and load all files with `sysctl --system`.',
      '- `dmesg` prints the kernel ring buffer (hardware, drivers, OOM kills); `-T` shows readable times; `journalctl -k` reads the same messages from the journal.'
    ],
    steps: [
      '```',
      'uname -r',
      'sysctl vm.swappiness',
      'sudo sysctl -w vm.swappiness=10',
      'echo "vm.swappiness = 10" | sudo tee /etc/sysctl.d/99-local.conf',
      'sudo sysctl --system',
      'sudo dmesg -T | tail',
      '```'
    ],
    why: [
      'Network and memory behaviour (forwarding, connection limits, swap) are tuned here, and the kernel log is where hardware and memory problems first appear.'
    ],
    pitfalls: [
      'A `sysctl -w` change that is not written to a file disappears at the next reboot.',
      'Later files in `/etc/sysctl.d/` override earlier ones; name yours to sort last.',
      '`dmesg` may need root on systems that restrict it.'
    ],
    related: ['lx-oom', 'lx-load'],
    links: ['ch:22', 'id:oom-dmesg'],
    sources: [MAN(8, 'sysctl'), MAN(5, 'sysctl.d'), MAN(1, 'dmesg')]
  },
  {
    id: 'lx-lsof', group: 'Performance and the kernel', title: 'Open files and ports: lsof',
    summary: 'Which process holds a file, a directory or a port open.',
    keywords: ['lsof', 'open files', 'file descriptor', 'lsof -i', 'what holds the port', 'port in use', 'address already in use', 'fuser', '/proc/pid/fd'],
    what: [
      '`lsof` (list open files) shows which processes have which files open. On Linux "files" include network sockets, so it also answers "what is using port 8080?".'
    ],
    how: [
      '- `lsof /var/log/app.log` lists processes with that file open.',
      '- `lsof -i :8080` lists processes using port 8080; `-i TCP -sTCP:LISTEN` only listening TCP sockets.',
      '- `lsof -p PID` lists everything one process has open.',
      '- `lsof +L1` lists open files that have been deleted (link count below 1).',
      'Each open file is a file descriptor, visible as a link under `/proc/PID/fd/`.'
    ],
    steps: [
      '```',
      'sudo lsof -i :8080',
      'sudo lsof /var/log/halcyon/app.log',
      'sudo lsof +L1',
      '```'
    ],
    why: [
      '"Address already in use" and "the disk is full but I deleted the file" are both answered by finding the process that still holds it.'
    ],
    pitfalls: [
      'Without sudo you only see your own processes.',
      'lsof can be slow on busy systems; narrow it with a path, `-i` or `-p`.',
      '`ss -tlnp` is a quicker alternative for ports alone.'
    ],
    related: ['lx-deleted-open', 'lx-sockets', 'lx-signals'],
    links: ['id:sig-lsof', 'id:sig-lsof2', 'id:ph-lsof'],
    sources: [UBU(8, 'lsof')]
  },
  // ---------------- Incident files ----------------
  {
    id: 'lx-deleted-open', group: 'Incident response', title: 'Deleted but still open: the disk that stays full',
    summary: 'Deleting a file a process still has open does not free the space until the process lets go.',
    keywords: ['deleted file', 'deleted but open', 'disk still full', 'df du mismatch', 'lsof +L1', 'phantom disk', 'space not freed', '/proc/pid/fd', 'truncate'],
    what: [
      'On Linux, deleting (`rm`) removes a file’s **name**. The data is freed only when no name points to it **and** no process has it open. A service still writing to a deleted log keeps using the space, so `df` shows the disk full while `du` cannot find the files.'
    ],
    how: [
      '1. `df -h` says the filesystem is full; `du -sh /*` adds up to much less.',
      '2. `lsof +L1` (or `lsof | grep deleted`) lists open-but-deleted files, with the process and size.',
      '3. Free the space by making the process close the file: restart or reload the service (or have it reopen its logs). As a last resort, truncating it through `/proc/PID/fd/N` (`: > /proc/PID/fd/N`) frees space without a restart.'
    ],
    steps: [
      '```',
      'df -h /',
      'sudo du -xsh / 2>/dev/null',
      'sudo lsof +L1',
      'sudo systemctl restart halcyon',
      'df -h /',
      '```'
    ],
    why: [
      'This catches out experienced admins: the obvious fix (delete the big log) appears to do nothing. Knowing why points straight at the process to restart.'
    ],
    pitfalls: [
      'Deleting more files does not help; the space is held by the open one.',
      'Prevent it by rotating logs with `postrotate`/`copytruncate` instead of deleting them.',
      'Truncating through /proc loses that log data.'
    ],
    related: ['lx-lsof', 'lx-find-disk', 'lx-logrotate'],
    links: ['ch:30'],
    sources: [MAN(1, 'df'), UBU(8, 'lsof'), MAN(2, 'unlink')]
  },
  {
    id: 'lx-inodes', group: 'Incident response', title: 'Out of inodes: full with space to spare',
    summary: 'A filesystem can run out of file entries before it runs out of bytes. df -i shows it.',
    keywords: ['inode', 'inodes', 'df -i', 'no space left on device', 'many small files', 'session files', 'inode exhaustion', 'iused', 'ifree'],
    what: [
      'Many filesystems (ext4 among them) have a fixed number of **inodes**, one per file or directory, set when the filesystem is created. Millions of tiny files can use them all up: writes then fail with "No space left on device" even though `df -h` shows free space.'
    ],
    how: [
      '- `df -i` shows inode use (`IUsed`, `IFree`, `IUse%`) per filesystem.',
      '- Find where the files are: `sudo find /var -xdev -type f | cut -d/ -f2-4 | sort | uniq -c | sort -rn | head`, or count one suspect directory with `find DIR -type f | wc -l`.',
      '- Delete what is safe to delete (old session or cache files), e.g. `find DIR -type f -mtime +7 -delete`.',
      '- Prevent recurrence with a scheduled clean-up (cron or a timer) or by fixing the application that never deletes them.'
    ],
    steps: [
      '```',
      'df -h /var; df -i /var',
      'sudo find /var/lib/php/sessions -type f | wc -l',
      'sudo find /var/lib/php/sessions -type f -mtime +7 -delete',
      'df -i /var',
      '```'
    ],
    why: [
      'If you only ever check `df -h`, this outage looks impossible. Checking `df -i` turns it into a five-minute fix.'
    ],
    pitfalls: [
      '`rm *` in a directory with a million files fails with "argument list too long"; use `find -delete`.',
      'Inodes are freed only when the files are actually deleted (and closed).',
      'Some filesystems (XFS, btrfs) allocate inodes dynamically and rarely hit this.'
    ],
    related: ['lx-find-disk', 'lx-cron'],
    links: ['ch:31'],
    sources: [MAN(1, 'df'), MAN(7, 'inode')]
  },
  {
    id: 'lx-compromise', group: 'Incident response', title: 'Responding to a compromised server',
    summary: 'Unknown logins, extra root accounts, miners and cron persistence: contain, preserve, remove.',
    keywords: ['compromise', 'hacked', 'intruder', 'attacker', 'incident response', 'uid 0', 'backdoor', 'persistence', 'crypto miner', 'miner', 'malicious cron', 'privilege escalation', 'evidence', 'contain'],
    what: [
      'A compromise means someone else can run commands on your server. Typical signs: logins you do not recognise, an extra UID-0 account, a process eating CPU (often a cryptocurrency miner), and a scheduled job that brings it back.'
    ],
    how: [
      'A practical order:',
      '1. **Observe** without changing much: `w`/`last` for sessions and logins, `awk -F: \'$3==0\' /etc/passwd` for extra root accounts, `ps aux --sort=-%cpu` for unknown processes, `ss -tnp` for connections.',
      '2. **Preserve evidence**: copy relevant logs and suspicious files (`cp -p`) somewhere safe before cleaning.',
      '3. **Contain**: block the attacker’s address at the firewall, lock or delete the accounts they created.',
      '4. **Remove persistence**: check every crontab (`/etc/crontab`, `/etc/cron.d/`, users’ crontabs), systemd units and timers, `authorized_keys` files and startup scripts.',
      '5. **Stop** the malicious processes (after persistence is gone, or they come back).',
      '6. **Recover and learn**: rotate credentials, patch how they got in, and, for a serious compromise, rebuild from a known-good state.'
    ],
    steps: [
      '```',
      'w; last -n 20',
      "awk -F: '$3 == 0 {print $1}' /etc/passwd",
      'ps aux --sort=-%cpu | head -n 5',
      'sudo ls -l /etc/cron.d/; sudo cat /etc/cron.d/*',
      'sudo ufw deny from 198.51.100.23',
      '```'
    ],
    why: [
      'Acting in the wrong order lets the attacker return (kill first, persistence left) or destroys the evidence you need to find out how they got in.'
    ],
    pitfalls: [
      'An attacker with root can hide processes and edit logs; local tools may lie.',
      'Killing a miner before removing its cron job just restarts it.',
      'After a root compromise, cleaning in place is never fully trustworthy; plan a rebuild.'
    ],
    related: ['lx-users', 'lx-cron', 'lx-firewall', 'lx-logs-auth', 'lx-account-lock'],
    links: ['ch:32'],
    sources: [{ title: 'NIST SP 800-61r3: Incident Response Recommendations', url: 'https://csrc.nist.gov/pubs/sp/800/61/r3/final' }]
  },
  {
    id: 'lx-incident', group: 'Incident response', title: 'A method for service incidents',
    summary: 'Status, logs, confirm, fix, verify: a repeatable order for "the service is down" pages.',
    keywords: ['incident', 'outage', 'troubleshooting', 'page', 'pager', 'service down', 'root cause', 'method', 'runbook', 'verify fix', 'postmortem', 'handover'],
    what: [
      'Most service incidents follow the same shape. A fixed order keeps you from guessing, and leaves a record others can follow.'
    ],
    how: [
      '1. **Status**: `systemctl status NAME`. Is it running, failed, restarting?',
      '2. **Logs**: `journalctl -u NAME -n 50` and the application’s own log. What did it say just before it stopped?',
      '3. **Confirm** the cause in the evidence (`grep` the config line it complains about, check `df`, `free`, the kernel log).',
      '4. **Fix** the cause, not the symptom (correct the config; free the space).',
      '5. **Restart** and **verify from the user’s side**: `systemctl is-active`, then `curl` the endpoint or check the port with `ss`.',
      '6. **Record** what happened and why in the ticket or a handover note.'
    ],
    steps: [
      '```',
      'systemctl status halcyon',
      'journalctl -u halcyon -n 30 --no-pager',
      'grep -n "^port" /etc/halcyon/app.conf',
      'sudo systemctl restart halcyon',
      'curl -sI http://localhost:8080 | head -n 1',
      '```'
    ],
    why: [
      'Under pressure people restart things and hope. A method finds the actual cause, proves the fix, and stops the same page arriving tomorrow.'
    ],
    pitfalls: [
      '"Active (running)" a second after restart is not proof; check again and test the service itself.',
      'Change one thing at a time so you know what fixed it.',
      'Write the cause down before you forget the details.'
    ],
    related: ['lx-systemd', 'lx-journal', 'lx-grep', 'lx-ip-curl'],
    links: ['ch:15', 'ch:19', 'id:cap-signoff'],
    sources: [{ title: 'Google SRE book: Effective Troubleshooting', url: 'https://sre.google/sre-book/effective-troubleshooting/' }]
  }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else g.TopicGuide.register('linux', T);
})(typeof window !== 'undefined' ? window : globalThis);
