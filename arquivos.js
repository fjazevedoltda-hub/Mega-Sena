// Entrega de arquivos: folha de compartilhamento no celular, download nos demais.
import { el, button, openModal, closeLayer, showToast } from './ui.js';

export const nowText = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Nome do arquivo sem acentos nem símbolos: "bolao-concurso-3100-familia.pdf"
export function pdfFile(bytes, ...parts) {
  const slug = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return new File([bytes], `${parts.filter(Boolean).map(slug).filter(Boolean).join('-')}.pdf`, { type: 'application/pdf' });
}

export async function deliver(file, done) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      done();
      return;
    } catch (e) {
      if (e.name === 'AbortError') { showToast('Envio cancelado. O arquivo não foi salvo.'); return; }
      if (e.name === 'NotAllowedError') { // preparar o arquivo demorou: o iOS exige um novo toque
        const wrap = el('div');
        wrap.append(button('Salvar arquivo', 'btn btn-primary', () => { closeLayer(); deliver(file, done); }));
        openModal('Arquivo pronto', wrap);
        return;
      }
    }
  }
  download(file);
  done();
}

export function download(file) {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
