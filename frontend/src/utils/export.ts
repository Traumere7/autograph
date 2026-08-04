/** 导出工具：基于 html2canvas + jspdf */
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

/**
 * 将 DOM 元素导出为高分辨率 PNG 并触发下载。
 */
export async function exportElementToPng(el: HTMLElement, filename: string, scale = 2): Promise<void> {
  const canvas = await html2canvas(el, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  })
  const link = document.createElement('a')
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}

/**
 * 将 DOM 元素导出为 A4 横向 PDF（超长内容自动分页）。
 */
export async function exportElementToPdf(el: HTMLElement, filename: string, scale = 2): Promise<void> {
  const canvas = await html2canvas(el, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  })
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()

  const imgW = pageW
  const imgH = (canvas.height * imgW) / canvas.width
  const imgData = canvas.toDataURL('image/jpeg', 0.95)

  let heightLeft = imgH
  let position = 0
  pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH)
  heightLeft -= pageH

  while (heightLeft > 0) {
    position -= pageH
    pdf.addPage()
    pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH)
    heightLeft -= pageH
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}
