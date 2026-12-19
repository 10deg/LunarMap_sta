import json,pathlib
q=lambda x:json.dumps(x,ensure_ascii=False)
changes=[('async function scanFolder(',pathlib.Path('bridge.js').read_text()+'\nasync function scanFolder('),
("blob = file.slice(offsets[i],offsets[i+1],'image/avif');","""blob = file.slice(offsets[i],offsets[i+1],'image/avif');
      if(blob instanceof LocalMapPart)blob=new Blob([await blob.arrayBuffer(signal)],{type:'image/avif'});"""),
("showFolderPicker();\n    setStatus('未选择底图目录');","await startLocalMaps();")]
pathlib.Path('changes.h').write_text(''.join('if(!replace('+q(a)+','+q(b)+'))return 0;\n' for a,b in changes))
