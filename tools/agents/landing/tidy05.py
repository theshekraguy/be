import io, re
p='docs/05-ARCHITECTURE.md'
s=io.open(p,encoding='utf8',newline='').read()
nl='\r\n' if '\r\n' in s else '\n'
lines=s.split(nl)
# 1. keep only the AQ17 version of the progress endpoint line
prog=[i for i,l in enumerate(lines) if l.startswith('GET  /v1/me/progress?tzOffsetMinutes=')]
if len(prog)>1:
    keep=[i for i in prog if 'AQ17' in lines[i]]
    drop=[i for i in prog if i not in keep[:1]]
    lines=[l for i,l in enumerate(lines) if i not in drop]
# 2. sort the contiguous AQ rows numerically
idx=[i for i,l in enumerate(lines) if re.match(r'\| \*{0,2}AQ\d+', l)]
start=min(i for i in idx if re.match(r'\| AQ(1[3-9]|2\d) ', lines[i]))
end=start
while end+1 < len(lines) and re.match(r'\| \*{0,2}AQ\d+', lines[end+1]): end+=1
block=lines[start:end+1]
block.sort(key=lambda l:int(re.match(r'\| \*{0,2}AQ(\d+)',l).group(1)))
lines[start:end+1]=block
io.open(p,'w',encoding='utf8',newline='').write(nl.join(lines))
