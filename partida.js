// Rede de segurança: se algum arquivo do app não carregar, explica em vez de mostrar tela vazia.
// (Script comum, separado dos módulos, para funcionar mesmo quando eles falham.)
(function () {
  function explain(file) {
    if (window.appIniciado || document.getElementById('falhaPartida')) return;
    var box = document.createElement('div');
    box.id = 'falhaPartida';
    box.setAttribute('role', 'alert');
    box.className = 'boot-error';
    box.textContent = 'O app não conseguiu iniciar' + (file ? ' (' + file + ')' : '') +
      '. Se você acabou de publicar no GitHub, espere alguns minutos e recarregue. ' +
      'Se continuar, confira se todos os arquivos do zip foram enviados. Seus jogos continuam salvos neste aparelho.';
    document.body.insertBefore(box, document.body.firstChild);
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    explain(t && t.src ? t.src.split('/').pop() : e.message);
  }, true);
  window.addEventListener('load', function () { setTimeout(explain, 8000); });
})();
