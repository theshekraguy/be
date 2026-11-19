import io, re, sys
# Resolves doc-table conflicts. Both sides' rows are kept (ours first); when both sides
# have a row with the same KEY (its first cell, e.g. "| **T-034 checkpoint** |"), ours
# wins — the same row edited on both sides is one row, not two. Refuses anything that
# is not a table row or an endpoint line, so a real conflict is never papered over.
ROW_KEY = re.compile(r'^\|\s*([^|]+?)\s*\|')

def key(line):
    m = ROW_KEY.match(line)
    return m.group(1) if m else line

for p in sys.argv[1:]:
    s = io.open(p, encoding='utf8', newline='').read()
    out, i, n = [], 0, 0
    pat = re.compile(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', re.S)
    for m in pat.finditer(s):
        ours, theirs = m.group(1).splitlines(), m.group(2).splitlines()
        for line in ours + theirs:
            if line.strip() and not line.startswith(('|', 'POST ', 'GET ', 'PATCH ', 'DELETE ')):
                sys.exit(f'{p}: non-row line in conflict: {line[:80]}')
        ours_keys = {key(l) for l in ours}
        out.append(s[i:m.start()])
        out.append(''.join(l + '\n' for l in ours))
        out.append(''.join(l + '\n' for l in theirs if key(l) not in ours_keys))
        i = m.end(); n += 1
    out.append(s[i:])
    io.open(p, 'w', encoding='utf8', newline='').write(''.join(out))
    print(p, 'resolved', n)
