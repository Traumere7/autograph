"""分析渲染出的 PDF 页面图：检查内容到页面边缘的距离，判断图表是否被页边界截断。"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path("exports")
THRESHOLD = 245  # 小于该值视为"有内容"（白底 ~255）

for img_path in sorted(OUT.glob("*_page*.png")):
    arr = np.asarray(Image.open(img_path).convert("L"))
    mask = arr < THRESHOLD
    if not mask.any():
        print(f"{img_path.name}: 空白页")
        continue
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    top, bottom = rows.min(), rows.max()
    left, right = cols.min(), cols.max()
    h, w = mask.shape
    print(
        f"{img_path.name}: 内容范围 top={top} bottom={bottom} left={left} right={right} | "
        f"距上边缘={top} 距下边缘={h - 1 - bottom} 距左={left} 距右={w - 1 - right} (页 {w}x{h})"
    )
