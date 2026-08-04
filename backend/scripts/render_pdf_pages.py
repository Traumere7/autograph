"""渲染 exports 下的 PDF 页面为 PNG，便于目视验证分页是否截断图表。"""
from __future__ import annotations

import sys
from pathlib import Path

import fitz  # PyMuPDF

OUT = Path("exports")
OUT.mkdir(exist_ok=True)

for pdf_name in ("dashboard.pdf", "paginated-test.pdf"):
    src = OUT / pdf_name
    if not src.exists():
        print(f"[skip] {pdf_name} 不存在")
        continue
    doc = fitz.open(src)
    print(f"[{pdf_name}] 页数 = {len(doc)}")
    for i, page in enumerate(doc):
        pix = page.get_pixmap(matrix=fitz.Matrix(1.6, 1.6))  # 适度放大便于查看
        img = OUT / f"{Path(pdf_name).stem}_page{i + 1}.png"
        pix.save(img)
        print(f"  渲染第 {i + 1} 页 -> {img.name} ({pix.width}x{pix.height})")
    doc.close()
print("done")
