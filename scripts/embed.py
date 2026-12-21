import base64, json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
src=root/'source'
files={'PAGE':'app.html','CSS':'ui.css','UI':'ui.js','PDF_JS':'vendor/pdf.mjs','PDF_WORKER':'vendor/pdf.worker.mjs','PDF_LICENSE':'vendor/LICENSE'}
constants='\n'.join('const '+name+'='+json.dumps((src/path).read_text(),ensure_ascii=False)+';' for name,path in files.items())
brand_png=base64.b64encode((src/'brand-reference.png').read_bytes()).decode()
brand_svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="48 16 70 70"><image width="159" height="103" href="data:image/png;base64,'+brand_png+'"/></svg>'
constants+='\nconst BRAND_SVG='+json.dumps(brand_svg)+';'
constants+='\nconst SAMPLE_PDF='+json.dumps(base64.b64encode((src/'fictional-lab.pdf').read_bytes()).decode())+';'
(root/'worker'/'index.js').write_text(constants+'\n'+(src/'server.mjs').read_text())
