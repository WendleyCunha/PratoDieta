# Ponto

App pessoal de ponto (abre pelo Chrome e instala na tela inicial, como um app).

- Foto do comprovante → o app lê data, hora e NSR sozinho, recorta a foto e guarda.
- Ordem do dia: entrada, saída para o almoço, volta, saída. Na saída do almoço oferece o alarme da volta (5 min antes) no Relógio do Android.
- Banco de horas pela jornada 08:00–17:24 com 1h de almoço (8h24 por dia útil), feriados nacionais e de São Paulo já marcados.
- Fechamento todo dia 25: ZIP com a planilha (.xlsx) e as fotos. Depois de guardar, dá para apagar o período e liberar espaço — o saldo continua no banco.

Tudo fica só no celular. A leitura do comprovante é feita no próprio aparelho com o Tesseract (código aberto, licença Apache 2.0), sem enviar nada para fora.

Para publicar uma versão nova: altere os arquivos e aumente `CACHE` em `sw.js` e `versao` em `index.html`.
