# Mega Virada • Conferidor

App para celular que cadastra, lê por foto e confere jogos da Mega-Sena e da Mega da Virada.
Não há servidor: os jogos ficam só no aparelho de quem usa.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `calc.js` | Dezenas, premiação, dinheiro e rateio |
| `dados.js` | Modelo, migração de versões, grupos, backup e gravação |
| `fotos.js` | Fotos dos recibos (IndexedDB) |
| `ia.js` | Leitura do recibo pelo Gemini |
| `relatorio.js`, `pdf.js` | PDF dos jogos por grupo e do bolão |
| `arquivos.js` | Compartilhar ou baixar arquivos |
| `resultado.js` | Busca do resultado do sorteio |
| `tela-*.js`, `concursos.js`, `grupos.js`, `backup.js`, `atualizacao.js`, `visor.js` | Telas |
| `nucleo.js`, `ui.js`, `navegacao.js`, `app.js`, `partida.js` | Ligação entre dados e telas |
| `sw.js` | Uso sem internet e atualização |
| `testes.test.js` | Testes automáticos (`npm test`) |

## Publicar uma nova versão

1. Troque o número em `VERSION` (`sw.js`) e em `APP_VERSION` (`dados.js`). Os dois precisam ser iguais.
2. Se criou um arquivo, inclua o nome na lista `FILES` de `sw.js`.
3. Envie todos os arquivos em um único commit.

O app verifica ao abrir, ao voltar para a tela e a cada 15 minutos, e então oferece "Atualizar".
Sem trocar o número, o aviso não aparece.

## Testes no GitHub

Crie o arquivo `.github/workflows/testes.yml` com:

```yaml
name: Testes
on: [push, pull_request]
permissions:
  contents: read
jobs:
  testes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm test
```

Nunca publique aqui backups, fotos de recibos ou a chave do Gemini.
