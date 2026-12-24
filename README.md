# Cofre – finanças pessoais

App estático de finanças pessoais, 100% offline (PWA) e com dados guardados só no aparelho (IndexedDB).

## Estrutura
- `app.js`: interface e coordenação das ações
- `modules/`: dinheiro/datas, armazenamento local, importação de extratos e conquistas
- `styles.css`: estilos da interface
- `index.html`: ponto de entrada do PWA

## Recursos
- Contas, cartões (fatura, limite, parcelas), receitas, despesas e transferências
- Perfil opcional salvo apenas no aparelho (sem conta online ou senha)
- Botão para zerar todos os dados com confirmação digitada e aviso de irreversibilidade
- Painel financeiro com progresso e conquistas por organização, contas em dia e economia consciente
- **Importação de extratos** OFX, CSV e XLSX: identifica Pix, débito, boleto, tarifas, fatura e parcelas, pré-visualiza lançamentos, evita duplicados e aprende categorias do seu histórico. XLSX lê a primeira aba e suporta arquivos de até 20 MB; XLS antigo deve ser convertido para XLSX ou CSV.
- Backup/restauração em texto e exportação CSV

## Publicar
Push na `main` → GitHub Actions publica no GitHub Pages (ative em *Settings → Pages → Source: GitHub Actions*).
No iPhone: abrir o link no Safari → Compartilhar → Adicionar à Tela de Início.

## Testes
`npm test` executa os testes unitários dos módulos com o test runner nativo do Node.js.
