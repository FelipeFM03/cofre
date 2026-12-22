# Cofre – finanças pessoais

App estático de finanças pessoais, 100% offline (PWA) e com dados guardados só no aparelho (IndexedDB).

## Estrutura
- `app.js`: interface e coordenação das ações
- `modules/`: dinheiro/datas, armazenamento local, importação de extratos e conquistas
- `styles.css`: estilos da interface
- `index.html`: ponto de entrada do PWA

## Recursos
- Contas, cartões (fatura, limite, parcelas), receitas, despesas e transferências
- Painel financeiro com progresso e conquistas por organização, contas em dia e economia consciente
- **Importação de extratos** OFX e CSV: identifica Pix, débito, boleto, tarifas, fatura e parcelas, evita duplicados e aprende categorias do seu histórico
- Backup/restauração em texto e exportação CSV

## Publicar
Push na `main` → GitHub Actions publica no GitHub Pages (ative em *Settings → Pages → Source: GitHub Actions*).
No iPhone: abrir o link no Safari → Compartilhar → Adicionar à Tela de Início.

## Testes
`npm test` executa os testes unitários dos módulos com o test runner nativo do Node.js.
