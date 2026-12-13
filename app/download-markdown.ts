export function downloadMarkdown(markdown: string, filename: string, contentType = "text/markdown;charset=utf-8") {
  const blob = new Blob([markdown], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
