# Changelog

## 1.1.13

- Evita que partículas reutilizadas herdem a aparência de impactos anteriores.
- Preserva as poses de ameaça da cobra em movimento reduzido e sincroniza o gavião com a trajetória do ataque.
- Suaviza o fim da batida de asas, acrescenta o fechamento do bico à mordida e dá finais próprios à pena e ao turbo.
- Ancora as patas dos chauás no galho durante a saudação.

## 1.1.12

- Corrige a escala e a ancoragem da preparação do gavião e aproxima os chauás animados da escala do bando.
- Mantém o formato das gotas do impacto enquanto estão no ar.

## 1.1.11

- Mostra a floresta antes do primeiro quadro WebGL e mantém a tela inicial estável ao digitar o nome.
- Mantém o tamanho do Chauá durante a mordida e restaura o pedido de orientação horizontal ao voltar para a tela cheia no celular.

## 1.1.10

- Concede a Medalha do Reencontro ao pousar no refúgio, com dois chauás reagindo e um chamado curto.
- Dá uma pose de preparação ao gavião, destaca a contração da cobra no bote alto e anima a mordida ao coletar fruta.
- Faz farpas, neve e água saírem na direção do impacto e distingue a quebra do escudo.

## 1.1.9

- Restaura a chegada ao refúgio por distância e a medalha opcional de 1.000 pontos, como na 1.1.6.

## 1.1.8

- Dá ao Chauá uma freada antes do pouso e mantém a pose no galho até a tela de resultado.

## 1.1.7

- Exige os quatro trechos e 1.000 pontos para vencer, com oportunidades de pontuar no último trecho.
- Mostra quatro chauás esperando pelo jogador na árvore do refúgio.
- Antecipa a preparação do bote, prolonga as poses e aumenta a presença dos trovões.

## 1.1.6

- Adiciona quatro poses ao bote do gavião com uma folha própria.
- Anima a rachadura dos troncos frágeis sobre a arte original e mantém a cobertura de neve na quebra.
- Mostra respingos de água no contato com troncos molhados.

## 1.1.5

- Prende o rastro do turbo à cauda do Chauá e dá uma pose de bote ao gavião.
- Emite farpas e pó na quebra de madeira e partículas de neve no ponto de contato.

## 1.1.4

- Dá mais presença aos trovões na mixagem da tempestade.
- Substitui gotas com cabeça redonda por riscos finos e afunilados no atlas da chuva.

## 1.1.3

- Remove as chamas do turbo e as setas de aviso de ataques.
- Reduz os flocos em voo e usa neve pré-composta que se acumula a partir das superfícies dos troncos.
- Faz as folhas responderem às rajadas e o pó de neve desprendido cair com aceleração.

## 1.1.2

- Substitui os textos dos ataques por indicadores direcionais e reduz as mensagens durante o voo.
- Adiciona três formas de flocos de neve, com rotação lenta e queda mais suave.
- Aplica rajadas verticais nos trechos de vento da jornada, com força menor no modo Amigável.

## 1.1.1

- Recupera o WebGL antes de permitir a retomada do voo e respeita a área segura do dispositivo no Pixi.
- Envia os estágios de neve à GPU antes do uso e corrige a troca de texturas das partículas.
- Atualiza a captura visual para WebGL e identifica a versão e a origem nos relatórios.

## 1.1.0

- Consolida o PixiJS/WebGL, o fundo sazonal direto do atlas, o brilho das frutas sob chuva, o carregamento progressivo da neve e a cena persistente.
- Faz frutas e poderes entrarem pela borda direita. Se faltar espaço para o poder antes da trilha, ele entra depois da última fruta.
- Atualiza o voo de referência do inverno para identificar a nova posição dos itens nos relatórios.

## 1.0.16

- Ativa as copas nevadas pré-compostas como padrão, com 16 níveis em quatro atlas.
- Suaviza a borda de acúmulo e distingue cobertura de intensidade do inverno no relatório.
- Refina o movimento das pétalas, das folhas, a iluminação de verão e a chuva de tempestade.

## 1.0.15

- Compara cache de copas e recorte direto no mesmo voo de referência.
- Inclui contadores de reconstruções, acertos de cache e recortes diretos no JSON.

## 1.0.11 — candidata em validação

- Reduz as pétalas da primavera para 3 no perfil detalhado e 1 no econômico; preserva o outono com 14/7 e mantém verão/inverno sem pétalas. Revisão de interface 1.0.11-ui2.

- Consolida correções de tela cheia, casca modular, madeira podre e neve progressiva sólida da 1.0.10.1.
- Atualiza simulações de Canvas e expectativas de geometria dos testes, assinatura do atlas da madeira podre e inventário de workflows; verificações de integridade e colisões mantidas.
- Alinha pacote e interface e documenta congelamento de funcionalidades, requisitos, limites e retorno. Progresso e regras floresta-v14 preservados.
- Testes da revisão exata, beta em aparelhos físicos e aprovação de lançamento são critérios distintos. Main e publicação permanecem separadas desta preparação.

## Versão jogável 1.0.0

- Integra a V2 de renderização e áudio, os sprites de ação, a cobra A2 e a
  separação de frutas e cobras por silhueta.
- A entrada do Refúgio usa quatro faixas em canvases intermediários.
- O acesso padrão carrega os novos sprites. O fallback preserva o jogo caso
  os arquivos de arte não carreguem.
- 1.0.0 é a identificação da versão jogável. A versão interna do pacote
  continua em 2.5.0 para preservar a sequência de versões.

### Alterado

- Resolução interna e densidade de decoração agora têm controles independentes
  no renderizador. Detalhada e Econômica mantêm os mesmos limites de pixels e
  efeitos; o modo Automático continua escolhendo os mesmos perfis. A separação
  permite avaliar nitidez e efeitos individualmente antes de mudar o orçamento.

### Corrigido

- A qualidade visual automática agora reconhece quadros rápidos e lentos
  alternados e travamentos recorrentes acima de 100 ms durante o voo.
  Antes, um quadro rápido ou um atraso longo apagava a evidência de lentidão.
- A decisão usa uma janela móvel de dois segundos: se pelo menos 35% desse
  tempo estiver em quadros acima de 1/42 s, reduz a qualidade. Um atraso isolado
  não provoca a redução. Os intervalos são limitados a 250 ms, como no loop.
- Após uma redução automática, a qualidade permanece reduzida durante o voo.
  Uma nova partida ou a seleção explícita de Automático permite reavaliar Alta.
  Pausa, inatividade e amostras inválidas limpam a medição sem elevar a qualidade;
  as escolhas manuais Alta e Baixa permanecem respeitadas entre partidas.

### Validação

- Regressões de lógica para lentidão mista, atrasos isolados, expiração da
  janela, inatividade, novos voos, escolhas manuais e telas de 60–240 Hz.
- `npm run test:quality` exercita o loop real, a resolução do canvas, as
  configurações, pausa/retomada e movimento reduzido no Chromium. Incluído no CI.
- A02/P02 do plano de evolução. Esta correção altera somente a adaptação visual;
  não muda física, encontros, pontuação, assets ou versão das regras.
- Validação física em Android/iOS continua pendente; os testes automatizados
  não demonstram ausência de stutters em todos os aparelhos.

O histórico das versões anteriores está no [README](README.md).
