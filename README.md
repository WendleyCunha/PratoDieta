# PratoDieta

Aplicativo Android para registrar refeições, peso e medidas.

[Baixar o APK](https://github.com/WendleyCunha/PratoDieta/raw/main/PratoDieta.apk)

## Como as atualizações funcionam

- `index.html` é o aplicativo. Ao abrir, quem já tem o PratoDieta instalado compara a versão dele com a deste arquivo e recebe a opção **Atualizar**.
- Para publicar uma versão nova, aumente o número em `<meta name="versao" content="...">` e descreva a mudança em `<meta name="novidades" content="...">`.
- `PratoDieta.apk` só precisa ser reinstalado quando muda algo do Android, como a permissão da câmera.
- A chave de assinatura do APK nunca deve ser colocada aqui.

Os registros de cada pessoa ficam só no próprio celular.

Fontes dos alimentos: Tabela TACO (NEPA/Unicamp), IBGE (POF 2008-2009), USDA e, na leitura do código de barras, [Open Food Facts](https://world.openfoodfacts.org) (licença ODbL).
