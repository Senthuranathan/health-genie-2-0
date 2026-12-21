from pathlib import Path
root=Path(__file__).resolve().parents[1]
rows=['HEALTH GENIE - FICTIONAL DEMO REPORT','No patient. Not a real medical record.','Hemoglobin: 13.4 g/dL','Urine pH: 6.0','Glucose: 92 mg/dL']
lines='BT /F1 18 Tf 54 748 Td ('+rows[0]+') Tj /F1 13 Tf'
for text in rows[1:]:
 lines+=' 0 -29 Td ('+text+') Tj'
stream=(lines+' ET').encode()
items=[
 b'<< /Type /Catalog /Pages 2 0 R >>',
 b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
 b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream',
 b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
]
pdf=b'%PDF-1.4\n'
offsets=[0]
for i,item in enumerate(items,1):
 offsets.append(len(pdf))
 pdf+=str(i).encode()+b' 0 obj\n'+item+b'\nendobj\n'
startxref=len(pdf)
pdf+=b'xref\n0 '+str(len(offsets)).encode()+b'\n0000000000 65535 f \n'
for p in offsets[1:]:
 pdf+=(f'{p:010d} 00000 n \n').encode()
pdf+=f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{startxref}\n%%EOF\n'.encode()
(root/'source'/'fictional-lab.pdf').write_bytes(pdf)
