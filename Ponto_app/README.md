# Ponto

App pessoal de ponto (abre pelo Chrome e instala na tela inicial, como um app).

- Foto do comprovante → o app lê data, hora e NSR sozinho, recorta a foto e guarda.
- Ordem do dia: entrada, saída para o almoço, volta, saída. Na saída do almoço oferece o alarme da volta (5 min antes) no Relógio do Android.
- Banco de horas pela jornada 08:00–17:24 com 1h de almoço (8h24 por dia útil), feriados nacionais e de São Paulo já marcados.
- Fechamento todo dia 25: ZIP com a planilha (.xlsx) e as fotos. Depois de guardar, dá para apagar o período e liberar espaço — o saldo continua no banco.

**Ligado ao PQI (versão 4):**
- Na primeira vez pede o e-mail e a senha do PQI (só uma vez; tem "Esqueci minha senha", que vai para Pedidos de acesso no PQI).
- **Bater com a digital**: usa o leitor do próprio celular. Só vale com o GPS ligado e dentro do raio do local cadastrado no PQI (200 m). A batida vai na hora para o PQI (hora do servidor) e fica guardada aqui também.
- **Foto do comprovante** continua (o RH pode desligar por pessoa no PQI). As marcações por foto ou digitadas vão para o PQI assim que houver internet, como inclusão com a foto.
- Quem usa precisa estar liberado no PQI: Cadastros › Colaborador › App de ponto.

As marcações e fotos ficam no celular e também no PQI. A leitura do comprovante é feita no próprio aparelho com o Tesseract (código aberto, licença Apache 2.0); para o PQI vai só uma cópia reduzida da foto.

Para publicar uma versão nova: altere os arquivos e aumente `CACHE` em `sw.js` e `versao` em `index.html`.
