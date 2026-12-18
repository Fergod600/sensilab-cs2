# Registro de decisões

> Os experimentos citados aqui (`sim/*.sim.ts`, `src/sim/`) ficam numa bateria de testes à parte, fora deste
> repositório, que usa o código do app como ele está aqui.

Decisões tomadas de forma autônoma durante o desenvolvimento. Cada uma pode ser revista.

1. **Stack: Vite + TypeScript strict + Vitest, sem framework de UI** (Three.js foi usado até a decisão 34). Three.js dá `PerspectiveCamera`
   com FOV vertical (projeção igual à do jogo); a UI tem só 3 telas, então TS puro basta.
2. **Gráficos em SVG feito à mão**, sem biblioteca de gráficos.
3. **FOV vertical fixo em 73,74°** (90° horizontais em 4:3, Hor+). O aspecto da câmera muda conforme a proporção.
4. **4:3 esticado**: renderiza em 4:3 e estica o canvas via CSS até a área 16:9 — reproduz a percepção de 1,333×.
5. **DPI não entra na rotação**: o navegador entrega counts; DPI é usado só para eDPI, cm/360 e calibração.
6. **Calibração opcional de counts** (fator multiplicador sobre `movementX/Y`) por causa do possível escalonamento
   por `devicePixelRatio` no Chrome. Padrão = 1.
7. **Entrada de movimento**: `pointerrawupdate` quando disponível; senão `mousemove`. Nunca os dois.
8. **Seed determinística** para o roteiro de alvos, para que rodadas sejam comparáveis (modo refinar).
9. **Pesos do algoritmo de sugestão** (heurísticos, ajustáveis em `src/analysis/suggest.ts`):
   overshoot−undershoot 0,45; oscilação 0,20; jitter 0,15; tracking 0,20; zona morta |viés| < 0,08;
   fator = clamp(1 − 0,5·viés, 0,85, 1,15).
10. **Faixa de referência dos pros**: 43,3–58,7 cm/360 (P25–P75 da CSDB, 818 pros, dez/2026; era 42–55 cm da SteamDB),
    apenas informativa. Ver decisão 49.
11. **Zoom sensitivity ratio** é só exibido/salvo; o teste não tem escopo (FOVs de escopo sem fonte oficial).
12. **Mobile/touch**: bloqueia o teste e mostra aviso.
13. **Pasta do teste de mira é `src/aim/`** (e não `src/test/` como no plano) para não confundir com `tests/` do Vitest.
14. **Flicks limitados ao campo de visão**: distância máxima = min(60°, metade do hFOV − 4°), para o alvo estar sempre
    visível (ex.: 4:3 → até 41°; 16:9 → até ~49°).
15. **Normalizações do algoritmo** (em `suggest.ts`): overshoot/undershoot médios limitados a 50% e
    `overUnder = clamp((over − under) × 4, −1, 1)`; `oscilação = clamp(correções/3, 0, 1) × sinal(taxaOver − taxaUnder)`;
    `jitter = clamp((inversões/s − 2)/8, 0, 1)`; `tracking = clamp(viés°/2, −1, 1)`. Sem tracking válido, o peso dele é
    redistribuído.
16. **Detecção de movimento**: parada do movimento principal quando a velocidade suavizada cai abaixo de
    max(10% do pico, 5°/s); correções = arranques acima de max(15% do pico, 8°/s) com histerese; trajetória
    reamostrada a cada 4 ms.
17. **Tracking**: ignora os primeiros 500 ms e 300 ms depois de cada virada do alvo (tempo de reação).
18. **Confiança**: alta com ≥ 10 alvos acertados, raw input e ≥ 65% dos alvos concordando com a direção; baixa com
    < 6 alvos ou sem raw input; média no resto. Meia-faixa: 3% / 5% / 8%.
19. **Refino (PSA)**: 3 etapas (eram 4; ver item 28), delta inicial ±15% (cai pela metade), mesma seed nas duas rodadas da etapa e ordem
    alternada entre etapas; pontuação = throughput de Fitts × (1 − 0,5 × taxa de cliques fora) × (0,7 + 0,3 × tracking).
    Empate abaixo de 3% mantém o centro.
20. **Three.js carregado sob demanda** (chunk separado, pré-carregado na tela de configuração).
21. **Cores do gráfico** validadas com o validador da skill dataviz contra a superfície `#161b22`:
    laranja `#d07a22` (passou do alvo) × azul `#3f8fd9` (parou antes).
22. **Telas de desenvolvimento** (`npm run dev` + `#demo` / `#cena` / `#cena-esticado`) para revisar o layout e o FOV
    sem pointer lock; não entram no build.
23. **Captura do mouse por clique na tela do teste**: o Chrome recusava o pointer lock pedido depois de entrar em tela
    cheia e carregar o Three.js (o gesto do botão "Começar" já tinha sido consumido), e o teste não iniciava. Agora a
    tela do teste mostra "Clique para começar" e o pointer lock é pedido dentro desse clique.
24. **Aba "Tempo de reação"** em 2D, com o cursor normal do sistema (sem pointer lock): 20 círculos vermelhos de
    26 px de raio, um por vez, em posição aleatória a pelo menos max(4 raios, 25% do menor lado) do anterior.
25. **Espera aleatória de 0,4 a 1,4 s** antes de cada alvo, para que não dê para antecipar o ritmo. Clique durante a
    espera conta como antecipação e reinicia a espera.
26. **Reação = início do movimento**: primeiro ponto (eventos coalescidos de `pointermove`) com deslocamento ≥ 3 px
    desde o alvo aparecer. O instante do alvo é o do quadro em que ele é desenhado (`requestAnimationFrame`).
    Abaixo de 100 ms conta como antecipação; se o mouse se mexeu nos 100 ms antes do alvo, a reação daquele alvo não
    é medida (só o tempo até o clique).
27. **Resumo pela mediana** (robusta a um alvo perdido), com média, melhor e desvio-padrão; comparação com 273 ms
    (reação) e ~400 ms (até o clique). Gráfico de série única em menta com linha tracejada de referência.
28. **Refino mais rápido**: 3 etapas × 2 rodadas curtas de 9 s (flicks 4,5 s, micro-ajuste 2 s, bola amarela 2,5 s com
    1 virada), contagem de 1,5 s e sem telas entre as rodadas: a tela do teste fica aberta e cada rodada começa com um
    clique, que também é exigido pelo pointer lock. Total ≈ 1 minuto (antes ≈ 2,5 minutos). A precisão final é ±3,75%
    (antes ±1,9%), suficiente porque o teste normal já limita a mudança a ±15%.
29. **DPI fixo**: os testes nunca alteram o DPI; só a sensibilidade do jogo varia. O campo de DPI virou botões
    400 / 800 / 1200 / 1600 (valores comuns) + "Outro".
30. **Resultado focado no número do jogo**: o destaque é a sensi com ponto decimal (como o jogo aceita) e o comando
    `sensitivity X` com botão de copiar. Faixa, cm/360, eDPI, régua e gráficos ficam em "Detalhes".
31. **Bola amarela explicada**: o alvo de tracking ficou amarelo (#ffd23f). A legenda "vermelha: mire e clique /
    amarela: não clique, só acompanhe" aparece na configuração, antes de cada rodada e no HUD quando o tracking começa.
32. **Interface minimalista, para o jogador comum**: a app mostra só a sensi para colocar no jogo, uma frase explicando
    o motivo, poucos números (acertos, tempo por alvo, quantas vezes passou ou parou antes) e o tempo de reação
    comparado com a média das pessoas. cm/360, eDPI, FOV, régua dos pros, gráfico de overshoot, fontes e
    "confiança" saíram da interface (continuam nos cálculos e na documentação). A resolução saiu do formulário: só
    o formato da tela importa para o teste, então cada formato usa a resolução mais comum dele.
    Os nomes viraram "Teste rápido (15 s)" e "Teste preciso (1 min)" no lugar de "teste" e "refino".
33. **Instruções das bolas em pop-up**: não aparecem mais na tela inicial nem na tela "Clique para começar". Ao escolher
    "Teste rápido" ou "Teste preciso", um pop-up (`<dialog>`) mostra as instruções com os botões "Entendi" (começa) e
    "Voltar" (Esc ou clique fora também voltam). O lembrete "Siga a bola amarela" continua no próprio teste.
34. **Quadro 2D no lugar da cena 3D**: o Three.js (~530 kB) saiu. O teste é um quadro com a imagem de fundo, a mira e
    o alvo como elementos HTML movidos por `transform` (sem WebGL, sem redesenhar o fundo). A mira se move pelo
    quadro em vez de a câmera girar. Posição na tela = projeção do jogo (x = centro + fx·tan(yaw)), então um alvo
    aparece onde apareceria no jogo e exige o mesmo movimento de mão. Os alvos são desenhados como círculos com o raio
    do centro da tela; o acerto continua sendo medido em graus. A mira para na borda do quadro, e os alvos e o
    trajeto da bola amarela foram limitados para caber nele. JS total ≈ 51 kB (≈ 19 kB gzip) + imagem de 128 kB.
35. **Som de acerto** gerado com Web Audio (bipe de 90 ms), sem arquivo de áudio. Também na aba Reação.
36. **5 presets de treino** (Horizontal, Diagonais, Longe, Perto, Misto), cada um com roteiro fixo (seed própria) e um
    estilo de flick (desvio vertical e faixa de distância). Sorteio sem repetir o anterior; o último fica salvo no
    navegador. No teste preciso, as duas rodadas de uma etapa usam o mesmo preset (comparação justa) e cada etapa
    usa um preset diferente.
37. **Imagem de fundo** (`src/assets/fundo-quadro.jpg`) fornecida pelo usuário, usada no quadro do teste e na aba
    Reação, com um escurecimento leve para os alvos aparecerem. É um print de um jogo: o uso público pode ter
    restrição de direitos autorais.
38. **Vistoria (revisão geral)**:
    - Alvos limitados a 75% do meio campo de visão. Antes eles podiam ficar a 3° da borda; como a mira para na borda
      do quadro, um overshoot perto dela era cortado e o teste tendia a sugerir sensi maior do que deveria. Flicks
      longos que não cabem do lado da vez usam a maior distância que cabe (máx. ~40° a partir do centro em 16:9).
    - O HUD só reescreve textos quando mudam (antes reescrevia a cada quadro).
    - Sensi no HUD com ponto decimal, como no resto da app.
    - Removidos ~270 linhas de CSS das telas antigas (régua, cm/360, tabelas, métricas).
39. **Botão de som** no topo (liga/desliga), salvo no navegador. Ao ligar, toca o som uma vez como prévia.
40. **Atalhos nas telas de resultado**: Espaço = ação principal (testar a sensi sugerida; se não mudou, teste
    preciso) e R = repetir com a mesma sensi. Na aba Reação, Espaço ou R jogam de novo direto. Ignorados quando o foco
    está em campo, botão ou pop-up, e durante o teste. Uma linha com as teclas aparece abaixo dos botões.
41. **Resoluções**: o campo de resolução voltou ao lado do formato, com as resoluções comuns do jogo para cada
    formato e a do monitor incluída na lista quando cabe no formato (sem mostrar a resolução do monitor na tela). A
    configuração inicial usa a resolução do monitor quando ela é 16:9 ou 16:10.
42. **Quadro responsivo**: proporção da resolução escolhida encaixada em qualquer monitor (barras pretas em cima/baixo
    ou nas laterais; esticado ocupa a tela toda e estica também a imagem de fundo, como o jogo). A mira e os textos do
    teste escalam com a altura da tela (de notebooks a 4K), e o alvo é redesenhado quando a janela muda de tamanho
    (ex.: ao entrar em tela cheia). Verificado em 16:9, 16:10, ultrawide e 5:4 (`#cena?r=LxA&m=modo`, só em dev).
43. **Reação com o mouse em movimento** (substitui a decisão 26): a reação é o momento em que a mira começa a
    *acelerar em direção ao alvo*. Mede a velocidade de aproximação (redução da distância ao alvo, janela de 16 ms);
    o movimento dos primeiros 90 ms depois de o alvo aparecer é o "movimento que já existia" (ninguém reage tão
    rápido); a reação é o primeiro ponto acima de max(velocidade mínima, 25% do ganho até o pico), recuando ponto a
    ponto até onde a subida começou. Com o mouse parado, é o início do movimento. Abaixo de 100 ms não conta. Alvos
    sem medida são ignorados em silêncio (sem aviso para o jogador). Velocidade mínima: 0,1 px/ms na aba Reação,
    15°/s no teste de sensi.
44. **Um teste só para sensi e reação**: o teste de sensibilidade mede a reação em cada flick acertado (do alvo
    aparecer até a mira começar a ir para ele) e o resultado mostra a sensi sugerida e o tempo de reação (mediana),
    comparado com a média de 273 ms. No teste preciso, a reação junta os flicks de todas as rodadas. O histórico
    guarda a reação de cada teste. A aba Reação continua disponível como teste separado.
45. **Prévias animadas no pop-up de instruções**: cada bola tem um mini quadro com a imagem de fundo, animado só com
    CSS (sem GIF/vídeo): na vermelha, a mira vai até a bola, clica e ela some; na amarela, a bola vai de um lado para
    o outro e a mira a acompanha com um pequeno atraso. Elas animam mesmo com "reduzir movimento" ligado no sistema
    (a animação é a própria explicação); o resto da app continua respeitando essa opção. Sem setas na amarela.
46. **Teste por alvos, não por tempo** (análise do vídeo de teste do usuário): antes, aos 7 s o bloco mudava *por
    tempo* e a bola vermelha na tela era trocada na hora por uma menor, sem acerto; e a bola amarela começava
    instantaneamente. Agora:
    - teste rápido = 20 bolas vermelhas: 13 grandes (raio 1,5°) e 7 pequenas (0,6°). O tamanho só muda entre um
      acerto e o próximo alvo; alvo não acertado em 4 s é pulado (conta como não acertado) para o teste nunca travar;
    - cliques fora da bola contam como "cliques errados"; **precisão** = acertos / (acertos + cliques errados),
      mostrada no resultado e salva no histórico;
    - antes da bola amarela, um aviso "Agora siga a bola amarela" com contagem de 5 s, com a bola já parada no lugar
      onde vai começar (o jogador põe a mira em cima antes de ela andar); depois 4 s de bola amarela;
    - teste preciso = 6 rodadas de 10 bolas vermelhas (7 + 3), **sem** bola amarela, para manter ~1 minuto (5 s de
      aviso em cada rodada somariam 30 s). A pontuação do preciso já tratava a falta de tracking igual para as duas
      sensis comparadas.
47. **Undershoot pesa 60% do overshoot** (`PESO_UNDERSHOOT` em `suggest.ts`): na literatura de movimentos de mira,
    parar antes e corrigir no mesmo sentido é mais barato que passar e voltar (Elliott et al. 2004), e acontece
    mesmo com a sensi certa. Com pesos iguais, o teste tendia a sugerir sensi maior para quem só "chega com
    cuidado". O valor 0,6 é heurístico; a evidência é mista (ver `docs/pesquisa.md`, seção 8).
48. **Limite da faixa ótima 20–80 cm/360** (Boudaoud et al., NVIDIA): a sugestão nunca leva a sensi para fora dessa
    faixa; se a sensi atual já está fora, ela só pode andar em direção à faixa. Quando o limite age, a app avisa.
49. **Referência dos pros atualizada para a CSDB** (maior amostra: 818 pros ativos, dez/2026): P25–P75 de eDPI
    708–960 = 43,3–58,7 cm/360, mediana 52 cm. Continua só informativa: o teste do jogador manda.
50. **Bola amarela de volta ao teste preciso**: sem ela, o refino escolhia a sensi só pelas bolas vermelhas e não
    media o seguir alvo. Cada rodada curta agora termina com a bola amarela: aviso de 1,5 s (bola parada onde vai
    começar) e 2,5 s andando, com 1 virada. Isso soma ~24 s às 6 rodadas, e o teste passa a durar ~1,5 min. O pop-up de
    instruções dos dois testes diz exatamente quando ela aparece. A frase sai dos números da sequência
    (`quandoAmarela` em `timeline.ts`), para nunca ficar diferente do que o teste faz.
51. **Sensi média do histórico** (`src/analysis/media.ts`): média ponderada das sensis recomendadas nos últimos 10
    testes do jogo, mostrada em "Seus testes" a partir de 2 testes. Peso = tipo (preciso 2, rápido 1) × confiança
    (alta 1, média 0,7, baixa 0,4) × desempenho. O desempenho é (pontuação ÷ melhor pontuação)², com a pontuação de
    `pontuacaoRodada`; no preciso entra a média das 6 rodadas. Ela passou a ser gravada no histórico (`pontuacao`),
    e testes antigos, sem ela, entram com 0,5. A média é feita em cm/360, para testes com DPI diferente não distorcerem,
    e volta para a sensi no DPI do teste mais recente. O quadrado e os pesos são heurísticos. *(Dez/2026: a tela
    deixou de mostrar a sensi média e o arquivo foi removido na revisão de 17/12; a `pontuacao` segue no histórico.)*
52. **Correções são sinal de sensi alta** (substitui a "oscilação" das decisões 9 e 15): no estudo da NVIDIA o número
    de submovimentos cresce sempre com a sensi, inclusive nas mais baixas. Antes, "parou antes + várias correções"
    empurrava para aumentar. Agora o componente `correcoes` = clamp((correções por alvo − 1) / 2, 0, 1) só soma para
    o lado de reduzir. A referência de 1 correção por alvo e a saturação em 3 são heurísticas.
53. **Sinal de sensi baixa = mão no limite**: velocidade de pico do movimento principal convertida em velocidade da
    mão (`°/s ÷ 360 × cm/360`). Acima de 100 cm/s começa a contar, e satura em 150 cm/s (velocidade máxima do braço
    medida por Casiez et al. 2008). Subtrai até 0,5 do viés. Na prática só aparece com sensi bem baixa (≈ 120+ cm/360)
    ou flicks muito longos, que é onde o estudo da NVIDIA viu o giro limitado pela mão.
54. **Cada alvo pesa pela dificuldade de Fitts** (bits) nas médias do viés: a sensi errada custa mais em alvos
    difíceis, e no CS2 a cabeça é um alvo pequeno.
55. **Aquecimento**: os 2 primeiros alvos de cada rodada ficam fora do viés, da confiança e da pontuação, quando
    sobram pelo menos 6 (o estudo descartou metade das tentativas de cada sensi por adaptação). A confiança alta
    passou a pedir ≥ 9 alvos analisados. O resumo mostrado ao jogador continua com todos os alvos.
56. **Teste preciso com tempo de movimento e teste t**: a pontuação por alvo é bits ÷ (tempo − reação), como no
    estudo (a reação não depende da sensi e só traz ruído; sem reação medida, usa a mediana da rodada; mínimo de
    80 ms). Cada etapa compara as pontuações por alvo das duas sensis com o teste t de Welch e só escolhe um lado se
    |t| ≥ 1; senão mantém o centro. Dentro da faixa ótima o desempenho é quase plano, então com ~8 alvos por sensi
    muitas etapas vão empatar, e isso é o resultado honesto. A escala de `pontuacaoRodada` mudou (fica maior).
57. **Versão da pontuação no histórico** (`pontuacaoVersao`, `PONTUACAO_VERSAO` em `history.ts`): o cd4c439 tirou o
    tempo de reação e os 2 primeiros alvos de `pontuacaoRodada`, e a pontuação ficou ~60–70% maior. A sensi média
    (item 51) compara cada teste com a melhor pontuação, então misturar as duas escalas faria os testes novos
    parecerem sempre melhores. Agora cada teste grava a versão do cálculo, e a média só compara pontuações da versão
    atual. As outras, incluindo as sem versão (= 1), entram com desempenho 0,5, igual a teste sem pontuação.
    Quando a escala mudar de novo, é só subir `PONTUACAO_VERSAO`.
58. **Simulador de jogadores** (`src/sim/`, experimentos em `sim/`, rodam com
    `npx vitest run -c vitest.sim.config.ts sim/<arquivo>.sim.ts`): cada jogador tem ruído motor proporcional à
    velocidade, piso de precisão, velocidade máxima da mão, viés do movimento principal, tremor de ~10 Hz e tempo de
    reação, e escolhe a duração de cada submovimento de forma ótima (Meyer et al. 1988). Ele joga o roteiro real do
    teste e passa pelas mesmas métricas e pela mesma sugestão do app. A curva de desempenho × cm/360 reproduz o estudo
    da NVIDIA (platô ~20–80 cm, acerto cai a 5 cm, giro limitado pela mão a 160 cm). Serve para medir se a sugestão
    leva o jogador para o seu próprio ótimo, coisa que não dá para medir só com testes unitários.
59. **Diagnóstico da regra antiga** (decisões 52–56): no simulador ela quase não saía do lugar (48% → 57% dos casos
    no platô depois de 6 rodadas). Motivos: o tremor gera inversões em qualquer sensi, então o componente `jitter`
    ficava saturado e sempre empurrava para reduzir; overshoot − undershoot ficava perto de 0 em qualquer sensi; o
    limiar de 100–150 cm/s da mão quase nunca disparava; e ±15% por rodada é pouco para quem está longe do ótimo.
60. **Regra nova do teste rápido**: estimativa de log2(cm/360 atual ÷ ótimo) =
    0,633 + 0,818·log2(cm/360 ÷ 40) − 0,668·overshoot − 1,952·erroClique − 0,427·inclinação − 0,3·tracking.
    - `overshoot` = fração dos alvos em que passou da borda; `erroClique` = cliques fora ÷ (acertos + cliques fora);
      `inclinação` = inclinação de log(pico de velocidade) × log(distância) nos flicks (≈ 1,3 normal, perto de 0
      com a mão no limite; não depende da velocidade máxima de cada pessoa).
    - O termo log2(cm/360 ÷ 40) é o centro geométrico da faixa ótima da NVIDIA (20–80): o estudo achou esse platô
      para todos os participantes, então estar longe de 40 já é informação. Ele sozinho explica a maior parte;
      os sinais refinam (erro médio 0,44 → 0,42 log2 no ajuste, e principalmente evitam tirar alguém do platô).
    - Saíram: jitter (dominado pelo tremor), undershoot (correlação ~0 com a distância ao ótimo; Elliott et al.
      2004), correções (não acrescentou nada além dos outros sinais; continua no resumo) e o limiar de cm/s da mão
      (trocado pela inclinação).
    - Coeficientes ajustados por mínimos quadrados numa população simulada (larga, seed 42) e validados em outras.
      O peso do tracking é heurístico (o simulador não tem tracking).
    - Passo = 0,8 × estimativa, limitado a ±1 em log2 (no máximo dobrar ou cortar pela metade), e "manter" abaixo de
      ±0,2 (≈ ±15%). Continua sem sair de 20–80 cm/360.
    - Confiança: baixa sem raw input ou com < 6 acertos analisados; alta com ≥ 12; senão média. A faixa mostrada
      ficou ±5/8/12% (antes ±3/5/8%), mais honesta com o platô.
61. **Teste preciso com passo maior e simétrico**: 1ª etapa em sensi ÷ 1,5 e × 1,5 (antes ±15%), depois ±25% e
    ±12,5%. Com ±15% as duas sensis caíam no mesmo platô e o teste quase não mudava nada. No simulador, depois de
    um teste rápido, a perda média caiu de 2,1% para 1,6% (população larga) e de 5,5% para 4,1% (ótimos lentos).
    A faixa do resultado vira ±12,5%. A pontuação não mudou, então `PONTUACAO_VERSAO` continua 2.
62. **Resultado no simulador** (`sim/validacao.sim.ts`, populações não usadas no ajuste, começando de 8 a 150
    cm/360): sem mudar, 6–7% de perda média e ~45% no platô; 1 teste rápido, 1,6–2,2% e ~78%; 2 testes rápidos,
    0,8–1,0% e 92–99%. Na regra antiga, 3 testes davam 4,8–6,3% e ~45–49%. Limite conhecido: se o ótimo real de
    alguém for bem acima de 80 cm (população "deslocada" do simulador), a trava de 20–80 impede chegar lá. O simulador
    é um modelo calibrado pelo estudo, não dado real: os números servem para comparar regras, não como promessa.
63. **Correção com gravações reais** (ver docs/pesquisa.md, seção 9): o primeiro jogador gravado (40 cm/360) mostrou
    que cliques fora (20–36%), inclinação pico × distância (0,4–0,8) e atraso no tracking (~2°) eram iguais em
    qualquer sensi. Com a regra da decisão 60, dois testes na mesma sensi deram "manter" e "reduzir 34%".
    - Simulador: jogadores com "pressa no clique" (clicam sem conferir quando a mira para a até 2,5 raios do alvo),
      o que reproduz 18–35% de cliques fora.
    - Regra refeita no simulador novo: estimativa = 0,368 + 0,907·log2(cm/360 ÷ 40) − 1,205·overshoot. Cliques fora,
      inclinação e correções não melhoraram a validação e saíram; o tracking (não simulado e constante nas gravações)
      também. Eles continuam no resumo; cliques fora acima de 20% ganham um aviso de "pressa no clique".
    - Passo, zona de manter e trava de 20–80 cm continuam (decisão 60). Limitar o passo a ±0,5 log2 piorou quem
      começa longe do ótimo.
    - Teste preciso: a comparação por alvo (`pontosComparacao`) não usa mais a nota do tracking, que era uma só para a
      rodada e inflava o teste t, e cada alvo paga só pelos próprios cliques fora. |t| mínimo passou de 1 para 1,5.
      `pontuacaoRodada` não mudou (`PONTUACAO_VERSAO` continua 2).
    - Resultado no simulador com pressa (`sim/validacao.sim.ts`, populações fora do ajuste): 2 testes rápidos,
      perda média 1,6–2,1% e 75–88% no platô; a regra da decisão 60 ficava em 3,3–3,4% e 48–66% mesmo com 3 testes
      (`sim/politicas.sim.ts`). Depois de 2 testes rápidos o teste preciso quase não muda o resultado: serve como
      confirmação. Nas gravações: os dois testes em 1,46 dão "manter", o teste em 0,97 sugere 1,27, e o preciso
      fica em 1,3 (nenhuma etapa com |t| ≥ 1,5).
    - Uma pessoa só: os números do simulador comparam regras; mais gravações devem confirmar.
64. **Regra baseada nos pontos em comum entre os estudos** (docs/pesquisa.md, seção 10). Novas fontes: dissertação
    de Boyacioglu (METU 2024, 545 pros de Overwatch 2), Warburton et al. 2023 (PNAS Nexus) e os resumos de Pang et
    al. 2019, Bohan et al. 2003 e Jellinek & Card 1990, cruzadas com NVIDIA, Casiez e Roberts/Elliott.
    - Estimativa = 0,37 + 0,908·log2(cm/360 ÷ 40) − 1,195·overshoot ponderado pela dificuldade de Fitts. A
      ponderação vem do consenso "sensi alta custa mais nos alvos difíceis"; no simulador ela empata com a fração
      simples.
    - Mão a mais de 100 cm/s (p90 dos flicks) → nunca reduzir. Como termo ajustado, a velocidade da mão ganhou peso
      com o sinal trocado (mede braço rápido, não braço no limite), então virou só trava.
    - Testados e descartados no simulador: só puxar quem está fora de 20–80 (perda 2,0% → 3,1–3,5%), correções
      (empate) e juntar dois testes na mesma sensi (erro 0,613 → 0,608 log2).
    - O centro continua 40 cm (desempenho medido pela NVIDIA), e não 52 (preferência dos pros).
    - Validação do app inteiro (sim/validacao.sim.ts, 2 testes rápidos): perda 1,6% / 2,1% / 5,4% e platô 87% / 74% /
      55% (estreita / larga / ótimo lento), praticamente igual à regra da decisão 63. A troca não melhora o número;
      ela deixa a regra apoiada só no que os estudos concordam e protege o caso de sensi baixa com a mão no limite.
    - Nas gravações: de qualquer sensi testada (26,6 a 59,7 cm), a sugestão vai para 34–45 cm; os dois testes em
      1,46 dão "manter".
65. **Ótimo lento: teste preciso pareado** (plano do ponto fraco da decisão 64).
    - Diagnóstico (`sim/lento.sim.ts`): de quem tem o ótimo acima de 80 cm, a trava 20–80 custa só 2,9% (o melhor
      possível dentro dela), mas a regra perdia 9,7% porque parava em 30–50 cm. O ótimo lento existe mesmo com a mão
      limitada a 150 cm/s (5 de 20 jogadores acima de 80 cm), então não é defeito do simulador.
    - O que mais acompanha o ótimo no simulador é a velocidade máxima do braço (r = 0,6–0,7). A resolução da mão
      (Casiez), medida pelo espalhamento do fim do movimento principal, quase não acompanha (r ≈ 0–0,3;
      `sim/resolucao.sim.ts`). Os campos `erroFimPrincipal` e `erroLateral` ficam nas métricas, fora da regra.
    - Testados e descartados (`sim/consenso.sim.ts`, `sim/historico.sim.ts`):
      - velocidade da mão como termo contínuo: ótimo lento 5,3% → 4,3%, mas larga e estreita pioram 0,3 ponto;
      - somar o teste anterior em outra sensi (overshoot e mão nos dois): ótimo lento 5,7% → 5,0%, as outras pioram
        0,1;
      - trava da mão em 150 em vez de 100 cm/s: resultado idêntico (quase nunca dispara).
      Com uma rodada só, os sinais batem num teto: o erro vem da diferença entre pessoas, não do ruído.
    - **Adotado:** no teste preciso as duas sensis da etapa jogam o mesmo roteiro, então cada alvo é comparado com
      ele mesmo (teste t pareado do log da razão dos pontos, `testeTPareado`). Tira do ruído a diferença entre
      alvos, sem custar tempo. Validação (`sim/validacao.sim.ts`): rápido × 2 + preciso no ótimo lento 5,1% → 4,6%
      (p90 13,6% → 11,6%); rápido × 1 + preciso na larga 4,2% → 3,9%; estreita igual. Rodadas maiores (15–20 alvos)
      e passo que não encolhe depois de uma vitória ajudaram menos que isso (`sim/preciso.sim.ts`).
    - Nas gravações: a 3ª etapa (1,16 × 1,46) passa de t = 1,17 (Welch) para 1,64 (pareado) e o preciso termina em
      1,46 em vez de 1,3, a mesma sensi em que os dois testes rápidos dão "manter".
    - Quando a sugestão para em 80 cm, o aviso agora indica o teste preciso para conferir (ele não tem a trava).
66. **Curva pessoal a partir do histórico** (`src/analysis/curva.ts`).
    - Motivo: nas 9 rodadas reais de um jogador (26,6–59,7 cm/360, 102 alvos), juntar todos os alvos mostrou a curva
      dele com bem mais firmeza que qualquer rodada sozinha: pico em ~38 cm, platô de ~30 a ~46 cm, sem efeito de
      ordem das rodadas. É o método do estudo da NVIDIA (medir o desempenho em vários ganhos) aplicado a uma pessoa.
    - Cada teste guarda no histórico, por rodada, o cm/360 e os pontos de comparação de cada alvo
      (`rodadas`, `curvaVersao`); só rodadas com raw input entram. A curva usa os 12 testes mais recentes do jogo.
    - Modelo: ln(pontos) = parábola em log2(cm/360) + efeito do tipo de alvo (micro × flick, estimado dentro de cada
      rodada). O ajuste é por rodada, com mínimos quadrados ponderados que separam o ruído entre rodadas do ruído
      por alvo. A incerteza vem de sortear curvas compatíveis (normal multivariada × fator t, rodadas − 3 graus
      de liberdade). A primeira versão, que reamostrava rodadas, dava certeza demais: "≥ 90% fora do platô" estava
      certo só 11–14% das vezes no simulador.
    - Mínimos: 40 alvos, 5 rodadas, 3 níveis de cm/360 e 0,5 log2 entre o menor e o maior. Um teste preciso já basta.
      O pico nunca sai do trecho testado; na ponta, a tela sugere um teste preciso além dela.
    - **A curva só decide a sugestão com certeza**: atual fora do platô em ≥ 95% das curvas sorteadas → pico; dentro
      em ≥ 95% → manter; no meio, vale a regra do teste e a curva só aparece na explicação e na tela.
      No simulador (`sim/curva-pessoal.sim.ts`, 2 rápidos + preciso + curva): estreita 1,9% → 1,9%, larga 2,1% →
      2,3%, ótimo lento 4,7% → 4,3%. Com 0,8/0,2 a larga ia a 3,5%.
    - Por que o simulador é o cenário pessimista: o ruído por alvo dele é 0,47–0,67 (log) contra 0,34–0,42 nas
      gravações reais, com até 0,19 de ruído extra entre rodadas (0 nas reais). E a "verdade" do simulador mede o
      desempenho de outro jeito (média simples, erros por rodada) que a pontuação do app (média em log, erros por
      alvo), o que também explica o teste preciso perder um pouco dos 2 rápidos lá.
    - Testado e descartado: medir o início do movimento por 15% do pico em vez de 15 °/s. O viés da reação com a
      sensi (+12 ms a 20 cm, +20 ms a 80 cm) continua (é a cinemática de movimentos maiores) e a curva não muda.
    - Nas gravações, reproduzindo os testes em ordem: a curva aparece depois do teste preciso (pico 38 cm, platô
      31–46) e nunca sobrepõe a regra. A 53,6 cm ela está 88% segura de que é fora do platô (abaixo dos 95%) e a regra
      já leva a 1,32.
67. **Sem a bola amarela nos testes; rodada do teste preciso com 14 alvos.**
    - A bola amarela (tracking) não entrava no cálculo desde a decisão 63: nem na estimativa, nem na comparação do
      teste preciso, nem na curva pessoal. Só mexia numa frase da explicação e num bônus da pontuação guardada.
    - Nas gravações do autor (15 rodadas): tempo na bola de 4% a 77%, e de 14% a 77% na mesma sensi (35,6 cm);
      quase sempre ~1,5° atrás dela; correlação com log(cm/360) de só −0,35. Com 1,2° de raio, 30°/s e viradas
      bruscas, mede mais o atraso do navegador e o palpite da virada do que a sensi. E os estudos em que o cálculo se
      apoia (Boudaoud et al.) medem a sensi com alvos de clique.
    - Saiu dos dois testes (`trackingMs: 0`; o motor ainda roda a bola, para experimentos). O tempo dela virou 4 bolas
      vermelhas a mais por rodada do preciso (10 → 14, ~12 pares por comparação em vez de ~8). Teste rápido: ~30 s →
      ~20 s; teste preciso: ~1,5 min → ~1min20 (0,72 s por alvo nas gravações reais).
    - `pontuacaoRodada` sem o bônus de tracking (`PONTUACAO_VERSAO` 3).
    - No simulador (`sim/validacao.sim.ts`, `sim/humanos.sim.ts`), rápido × 1 + preciso, 10 → 14 alvos:
      estreita 3,0% → 2,8% (p90 8,0 → 6,6%), larga 3,9% → 4,0% (p90 8,8 → 8,6%), ótimo lento 5,5% → 5,6%
      (p90 14,1 → 13,6%), humana 5,5% → 5,3% (no platô 38 → 44%). Ou seja, praticamente igual na média, com o pior
      caso um pouco melhor em 3 de 4 populações: a troca vale pelo teste mais curto e fácil, sem perder precisão.
    - *(Dez/2026: o motor da bola amarela também saiu, porque nenhum experimento a usou. As rodadas gravadas e os
      arquivos de feedback deixam de ter `tracking`, `raioTracking` e `inicioTracking`; arquivos antigos continuam
      legíveis, esses campos só são ignorados. Para voltar a testá-la, o código está no histórico do git, antes da
      revisão de 17/12.)*
68. **Faixa de sensi: platô contínuo, curva em U e teto de ±15%.**
    - **Erro corrigido**: o platô era `[menor, maior]` de todos os pontos a ≥ 97% do pico. Quando o ajuste saía em U
      (pontas melhores que o meio, o que é ruído: os estudos mostram U invertido), os pontos bons ficavam nas duas
      pontas e a faixa cobria todo o trecho testado, inclusive o meio que rendeu ~92%. Agora o platô é o trecho
      contínuo em volta do pico.
    - **Curva em U ou plana (b2 ≥ 0)**: o ajuste é refeito como reta em log (o melhor fica na ponta que rendeu mais) e a
      confiança fica 'baixa' ("Em formação"), porque a forma não diz onde está o pico.
    - **Teto de ±15% de sensi em volta do pico** (`CURVA_FAIXA_TETO`, campo `faixa` da curva, usado na tela, na
      sugestão e no histórico; o `plato` de 97% continua para as decisões da curva). Estudo na bateria de testes
      (`sim/faixa.sim.ts`, 4 populações × 56 curvas, depois de 1 e de 2 testes precisos), comparando o platô de 97%,
      98%, 99%, o platô ∩ intervalo do pico e o trecho com ≥ 50%/70% das curvas sorteadas no platô, cada um com teto de
      ±15%, ±10%, ±7% e sem teto:
      - nenhuma regra contém o ótimo de verdade em 90% dos casos: mesmo o platô sem teto fica em 30–77%. O que
        limita é o erro do pico (0,7–1,0 log2 nos robôs), não a largura da faixa;
      - o platô de 97% sem teto tinha 50–100% de largura média (maior ÷ menor sensi); com ±15% cai para 20–30%, e a
        pior perda dentro da faixa fica igual ou menor (população humana: 9–11% → 8–9%);
      - depois do teto, as regras mais finas (98%, 99%, incerteza) não ganham do platô de 97%.
    - O texto deixou de prometer "a menos de 3% do seu melhor" (nos robôs a pior perda real dentro da faixa é 3–11%):
      agora diz que é onde a pessoa rendeu melhor e que dentro dela a diferença é pequena.
    - A sugestão não muda: `sim/validacao.sim.ts` igual à decisão 67 (2,8%, 4,0%, 5,6%) e `sim/curva-pessoal.sim.ts`
      com a curva 1,8%, 2,2% e 4,1%.
69. **Teste preciso adaptativo e sugestão por passo parcial.**
    - **Problema**: um teste preciso quase sempre terminava em "mantenha" ou "Em formação". O teste t de cada etapa
      (|t| ≥ 1,5 com ~14 pares) empata num platô; a curva só decidia com 95% de certeza; ela tinha 3 parâmetros livres
      para 6 rodadas (a curvatura saía em U por ruído); e cada teste recomeçava do zero em volta da sensi atual.
    - **Prévia de forma na curva** (`CURVA_PREVIA`, `src/analysis/curva.ts`): pseudo-observações no ajuste por
      mínimos quadrados ponderados (equivale a um ajuste bayesiano). Curvatura b2 = −0,15 ± 0,08 (curvas verdadeiras
      dos robôs em ±1 log2 do ótimo: p50 −0,04 a −0,17, humana −0,17; curvas reais do autor −0,13 a −0,38) e pico em
      40 cm/360 ± 1 log2 (faixa de 20–80 da NVIDIA), que só pesa quando os dados não dizem nada. Graus de liberdade do
      t passam a R − 2. A prévia sozinha não mudou o fluxo antigo (que só usava a curva com 95% de certeza); ela é o
      que deixa a curva do meio do teste confiável.
    - **Teste preciso adaptativo** (`src/analysis/preciso.ts`): mesmas 3 etapas de 2 rodadas (~1min20), cada par
      no mesmo roteiro. A 1ª etapa joga em volta do pico dos testes anteriores (ou da sensi atual); depois de cada
      etapa a curva é refeita com as rodadas do teste e o histórico (`curvaPessoal(..., { minimos: false })`: basta 2
      rodadas em 2 sensis) e a próxima etapa joga a pico ÷ r e pico × r. O teste t continua guardado para a tela e o
      feedback, mas não decide mais. Sem raw input, vale o fluxo antigo.
    - **Sugestão por passo parcial** (`fecharPreciso`): sugestão = atual × (pico ÷ atual)^w, com w = probabilidade de
      a sensi atual estar fora do platô (`probForaDoPlato`; fora do trecho testado, w = 1). Mudança menor que 3%
      (`PRECISO_MUDANCA_MIN`) vira "mantenha". Desfechos novos: 'passo' (anda uma parte), 'curva' (w ≥ 0,95) e
      'empate' (mantém), com textos que mostram o melhor provável e o tamanho do passo.
    - **Alvos fora da rodada aparados** (`CURVA_ROBUSTA`): cada ln(pontos) fica dentro de mediana ± 3 MAD da rodada.
    - **Medido na bateria** (`sim/sequencial.sim.ts`: teste rápido e 3 precisos seguidos, aceitando a sugestão;
      perda média depois de cada teste, antes → depois):
      | População | Rápido | Preciso 1 | Preciso 2 | Preciso 3 |
      |---|---|---|---|---|
      | estreita | 2,2 | 2,5 → 2,3 | 2,5 → 2,4 | 2,4 → 2,4 |
      | larga | 3,4 | 3,6 → 3,1 | 3,6 → 2,9 | 3,4 → 2,9 |
      | ótimo lento | 6,1 | 4,4 → 3,0 | 3,8 → 2,8 | 3,1 → 2,7 |
      | humana | 4,2 | 4,8 → 3,9 | 4,5 → 3,6 | 4,3 → 3,6 |
      - "Vai e volta" (a direção da sugestão trocando entre testes) caiu de 33–67% para 0% no 3º teste; "piorou" no
        3º teste, de 15–25% para 4–9%.
      - `sim/validacao.sim.ts` (rápido × 1 + preciso): 2,8 / 4,0 / 5,6% → 2,4 / 2,5 / 2,8%, p90 do ótimo lento
        13,6 → 6,6%.
      - Variantes medidas e descartadas: passo inteiro até o pico (w = 1: vai e volta 50–65%), w = √p, escolha pelo
        desempenho esperado (média das curvas sorteadas; parecida, mais idas e voltas), prévia mais forte (b2 ± 0,04),
        razões 1,3 / 1,4 / 1,5→1,3 (1,6 fixo foi o melhor no conjunto: pontos dos dois lados do pico medem melhor
        onde ele está) e corte de 2 MAD.
      - Limite: a estimativa do ótimo pelos sinais de uma rodada (teste rápido) erra ~0,5 log2 entre pessoas e só
        ~0,13 dentro da mesma pessoa (`scripts/erro-sinais.ts`): o erro é um viés de cada pessoa, que só o teste
        preciso corrige.
    - **Dados reais** (autor, 5 testes, `scripts/faixa-real.ts`): o 1º teste já sugere 1,30 → 1,42 (pico 1,63,
      certeza 0,39) e o 2º 1,19 → 1,46; do 3º em diante o pico fica em 1,29 e a sugestão é "mantenha" (faixa
      1,12–1,48). Os passos parciais ficaram dentro da faixa final; o passo inteiro teria ido a 1,63–1,70, fora dela.
70. **Um teste preciso só, de até 14 rodadas (~3 min).**
    - **Pedido**: com a decisão 69, a melhor sugestão só vinha depois de 2 ou 3 testes precisos seguidos, o que cansa.
      Agora é um teste só, mais longo, que chega lá sozinho.
    - **Régua nova na bateria de testes** (`curvaVerdadeiraFina`, `robos/avaliar.ts`): a curva verdadeira de 12
      rodadas por ponto tinha ruído do tamanho das perdas medidas. O ótimo dela, medido de novo com outra semente, já
      "perdia" 3,0–3,4%. A nova usa 48 rodadas por ponto e suavização gaussiana de σ = 0,4 log2 (cache em `cache/`),
      e esse ruído caiu para 0,1–0,5%. Os números abaixo usam a régua nova; nas decisões anteriores as comparações
      eram pareadas (mesma régua para todas as variantes), então a ordem entre elas vale, mas as perdas absolutas
      eram infladas.
    - **Limite do cálculo** (`scripts/limite-curva.ts`): com uma grade ideal de 7 sensis centrada no ótimo, a perda da
      curva fica em 0,4–0,6% e não cai com mais rodadas (14, 28, 56 ou 112). O erro do pico (~0,3–0,5 log2) vem da
      pontuação, que não é exatamente o desempenho verdadeiro: mais rodadas não o corrigem. Por isso 14 rodadas bastam.
    - **Onde jogar** (`PRECISO_ESPACO`, `src/analysis/preciso.ts`): a 1ª etapa a ÷/× 2,4 e as seguintes a
      r = 2^(0,5 + 1,5·σ), entre 1,5 e 2,6, em que σ é o desvio do pico da curva (do intervalo p10–p90). Espaçar mais
      ganhou de 1,6 fixo em todas as populações (pontos dos dois lados, longe do pico, medem melhor onde ele está). A
      escolha pelo desempenho esperado das curvas sorteadas e passo inteiro até o pico não ganharam.
    - **Perda média** (`sim/sequencial.sim.ts`, régua nova):
      | População | 3 testes de 6 (antes) | 1 teste, 10 rodadas | 1 teste, 14 rodadas |
      |---|---|---|---|
      | estreita | 0,8 | 0,6 | 0,5 |
      | larga | 0,9 | 0,8 | 0,8 |
      | ótimo lento | 1,2 | 0,8 | 0,7 |
      | humana | 1,2 | 1,1 | 1,1 |
      O p90 também cai (ex.: ótimo lento 2,7 → 1,6%). Em `sim/validacao.sim.ts` (régua antiga): 2,4 / 2,5 / 2,8% →
      1,7 / 2,3 / 1,8%.
    - **Sugestão decidida antes do fim** (`sugestaoDecidida`, `PRECISO_DECISAO`): de propósito, quase nunca. O
      teste deve usar todas as rodadas para afinar a sugestão e a faixa. Só a partir de 10 rodadas, quando:
      - a sugestão está no platô em ≥ 99% das curvas sorteadas;
      - a certeza sobre a sensi anterior está num extremo (≤ 1% ou ≥ 99%);
      - as sugestões das 2 etapas anteriores são as mesmas (diferença < 3%).
      Nos robôs, disparou em 0% dos testes; com deriva de ±1% por rodada (aprendizado ou cansaço), em ~0,5%. Regras
      mais frouxas disparavam mais, mas erravam: com 2% e 2% e 8 rodadas, 0–2%; sem a concordância das etapas, a
      sugestão final mudava em 14–50% das vezes em que disparava.
      A tela aparece uma vez só. O botão principal é "Continuar o teste"; "Terminar agora" é a opção. Uma versão com
      treino da sensi sugerida nas rodadas restantes foi descartada a pedido do usuário.
    - **Aquecimento e cansaço**: nos testes reais do autor (`scripts/ordem-rodadas.ts`, 19 rodadas em 3 testes) a
      tendência com a ordem da rodada foi +0,5% por rodada (erro-padrão 1,1%), ou seja, nenhuma. Com deriva simulada de
      ±1% por rodada a perda quase não muda (±0,1 ponto), porque a ordem dentro de cada par alterna e cada par joga o
      mesmo roteiro. A curva não ganhou um termo para a ordem.
    - **App**: `PRECISO_ETAPAS` = 7. O HUD mostra "Rodada X de 14". Os botões mostram "~3 min". Os 3 mapas são
      embaralhados e trocam a cada 4 rodadas (`mapaDaRodada`). O convite para outro teste preciso deixou de ser o botão
      principal.

71. **Pontuação do teste preciso com reação fixa; 14 rodadas continuam necessárias.**
    - **Pergunta**: dá para reduzir as 14 rodadas sem perder precisão? E a lógica ainda pode melhorar?
    - **Medida mais firme** (`sim/sequencial.sim.ts`, `N_ROBOS=30`: 30 robôs × 4 inícios = 120 testes por população):
      o teste de N rodadas é o começo do de 14, então a diferença é medida no mesmo teste (pareada, com erro-padrão).
      Também passou a medir a faixa depois de cada etapa: largura, se contém o ótimo verdadeiro e a pior perda dentro
      dela. A largura não muda com o número de rodadas (o teto de ±15% da decisão 68 manda nela).
    - **Candidatas de pontuação** (`scripts/limite-curva.ts`, grade ideal de 7 sensis em volta do ótimo):
      - penalidade de erro pela taxa da rodada, e a mesma contando as bolas puladas como erro: não melhoraram (a
        população humana piorou de 0,4% para 0,6% em 14 rodadas). Descartadas;
      - só para diagnóstico, a reação verdadeira do robô no lugar da detectada: na população humana a perda com 56
        rodadas caiu de 0,5% para 0,3%. O erro estava na reação.
    - **Por quê** (`scripts/vies-reacao.ts`): a detecção do início do movimento atrasa mais em sensi baixa. Nos
      robôs humanos, a reação medida passa da verdadeira em 11 ms a 15 cm/360 e em 47 ms a 80 cm/360 (de 1,7% para
      8,1% do tempo de movimento). O tempo de movimento ficava menor justamente nas sensis baixas, e a curva puxava a
      sugestão para lá.
    - **Mudança** (`PONTUACAO_CURVA`, `src/analysis/suggest.ts`): os pontos de comparação descontam uma reação fixa de
      250 ms em todas as bolas, em vez da detectada. A reação não depende da sensi, então descontar um valor fixo não
      entorta a curva. Descontar 0 ou 150 ms ficou pior que 250.
      Diferença de perda por teste, reação fixa − detectada, nos mesmos 120 testes de 14 rodadas:

      | população | Δ perda (pontos) |
      |---|---|
      | estreita | −0,02 ± 0,04 |
      | larga | −0,21 ± 0,09 |
      | ótimo lento | +0,04 ± 0,06 |
      | humana | −0,25 ± 0,06 |

      Melhora na larga e na humana, empata nas outras duas. Nos testes reais do autor (`scripts/faixa-real.ts`) a
      sugestão final não muda (1,25) e o pico passa de 1,29 para 1,36.
    - `CURVA_VERSAO` sobe para 2: os pontos guardados nos testes antigos usavam a reação detectada, então esses testes
      saem da curva pessoal (o histórico continua aparecendo).
    - **Número de rodadas**, com a pontuação nova (perda da sugestão, média e p90; % das faixas que contêm o ótimo):

      | rodadas | estreita | larga | ótimo lento | humana |
      |---|---|---|---|---|
      | 10 | 0,57 / 1,60 / 37% | 0,84 / 1,89 / 36% | 0,97 / 2,36 / 15% | 0,75 / 2,27 / 57% |
      | 12 | 0,57 / 1,37 / 40% | 0,80 / 2,14 / 39% | 0,91 / 2,18 / 15% | 0,76 / 2,05 / 57% |
      | 14 | 0,52 / 1,20 / 40% | 0,78 / 1,95 / 42% | 0,86 / 2,08 / 18% | 0,79 / 1,93 / 63% |

      A regra combinada era reduzir só se nada piorasse: média até +0,05 ponto, p90 até +0,1 ponto e cobertura do
      ótimo até −2 pontos. Com 12 rodadas, o p90 piora 0,17 ponto na estreita e 0,12 na humana, e a faixa contém o
      ótimo 6 pontos menos vezes na humana. **Ficam as 14 rodadas.**
    - O fim antecipado continua raro: 0–3% dos testes, e nesses a sugestão final é a mesma.

72. **A sensi sugerida sempre fica dentro da faixa mostrada.**
    - **Problema** (teste real do autor, 16/12): a sugestão foi manter 1,25, mas a faixa mostrada era 0,93–1,23 e o
      texto dizia "A sua 1,25 ficou fora". O pico da curva era 1,07 e o platô de 97%, sem corte, ia de 0,81 a 1,40:
      a 1,25 rendia 99,1% do pico e estava no platô em 99,5% das curvas sorteadas, então manter estava certo. Quem a
      deixou de fora foi o corte de ±15% em volta do pico (decisão 68), que não olhava a sugestão.
    - **Na bateria de testes** (`sim/sequencial.sim.ts`, modo longo, 120 testes de 14 rodadas por população), a
      sugestão final ficava fora da faixa mostrada em 46% dos testes (estreita), 48% (larga), 35% (ótimo lento) e
      30% (humana).
    - **Mudança** (`faixaComSugestao` e `noPlatoDaCurva`, `src/analysis/curva.ts`):
      - a janela de ±15% desliza o mínimo para conter a sugestão, sem sair do platô. A largura continua a mesma;
      - uma sugestão fora do platô anda até a ponta mais perto dele (no teste preciso, o passo parcial pode parar
        antes do platô; no rápido, a sugestão dos sinais da rodada quando a curva já tem confiança média ou alta).
        Se essa mudança ficar abaixo de 3%, vale "mantenha", e a faixa se estende até a sensi mantida.
    - **Efeito medido**: a sugestão fora da faixa caiu para 0%. A sugestão do teste preciso não mudou em nenhum dos
      480 testes, porque o passo parcial já parava dentro do platô; a faixa contém o ótimo verdadeiro com a mesma
      frequência (diferença de até 2 pontos, dentro do ruído) e a pior perda dentro dela varia até 0,03 ponto. Na
      sequência de testes da bateria (rápido e depois precisos), nada mudou, porque nela o rápido roda antes de haver
      uma curva.
    - No caso real, a faixa passou a 0,95–1,25 e o texto diz que a 1,25 está dentro dela.

73. **Quando o desempenho não acompanha a sensi, o teste preciso mantém a sensi atual.**
    - **Problema**: o autor perguntou se o app sugere de verdade ou empurra um número. Com as 14 rodadas reais dele
      (16/12), a sugestão não depende da sensi de partida (0,70 → 1,03; 1,60 → 1,10; 2,00 → 1,08; 1,25 e 1,00 se
      mantêm) e não muda sem a prévia (`CURVA_PREVIA`). Mas, trocando ao acaso qual desempenho foi de qual sensi (20
      vezes), a sugestão ainda saía de 1,25 para 0,37 ou 2,31: o passo seguia o pico de uma curva feita de ruído.
    - **Mudança**: `pSemRelacao` (`src/analysis/curva.ts`) é um teste de permutação. A média de cada rodada (sem o
      efeito do tipo de alvo) é comparada com a sensi por reta + parábola (R²), contra 199 sorteios em que as sensis
      trocam de rodada. Se p > 0,2 (`PRECISO_SEM_RELACAO`, `src/analysis/preciso.ts`), o teste mantém a sensi
      anterior, não oferece terminar antes e a tela diz "Nenhuma velocidade foi claramente melhor", sem faixa.
      - "Confiança baixa" não serviu de critério: nos robôs ela aparece em parte das curvas finais e seguir o pico
        ainda acerta (custava até +0,62 ponto de perda no ótimo lento).
    - **Efeito**: no teste real do autor, p = 0,005 (o mínimo possível) e nada muda. Nos dados embaralhados, 17 de 20
      mantêm 1,25 (antes, 5); os 3 que mudam são o acaso esperado com p < 0,2. Nos robôs (`sim/sequencial.sim.ts`,
      modo longo, 120 testes por população), que sempre têm uma sensi melhor de verdade, o custo é pequeno:

      | limite de p | estreita | larga | ótimo lento | humana | testes que mudam |
      |---|---|---|---|---|---|
      | 0,2 (escolhido) | +0,16 | +0,26 | +0,06 | +0,22 | 8–23% |
      | 0,1 | +0,27 | +0,31 | +0,23 | +0,42 | 15–33% |
      | 0,05 | +0,33 | +0,61 | +0,29 | +0,55 | 23–43% |

      (perda média em pontos de desempenho, nova − antiga.) O ganho não aparece nos robôs, porque nenhum deles joga
      sem relação com a sensi: ele é para a pessoa que joga de forma irregular, que antes podia receber uma sensi
      muito longe da dela por acaso.

74. **Sem relação entre sensi e desempenho, a curva também não mexe na sugestão do teste rápido.**
    - **Problema** (revisão da lógica, 17/12): a decisão 73 protegia só o teste preciso. No teste rápido, uma curva
      "sem relação" com confiança média ou alta ainda decidia a sugestão (`recomendacaoDaCurva`) ou a puxava para o
      platô dela (decisão 72). Curvas de puro ruído saem assim com frequência: em 300 históricos simulados de 2 testes
      precisos com desempenho sem relação com a sensi, 48 (16%) tiveram confiança média ou alta, e em 22 deles a
      sugestão do rápido mudou (ex.: 2,00 → 1,79). Foi o caso do teste real do autor de 17/12 (confiança alta, sem
      relação).
    - **Mudança** (`sugerir`, `src/analysis/suggest.ts`): com `semRelacao(curva)`, a curva não decide nem leva a
      sugestão para o platô; quem decide é a própria rodada, como sem curva. A curva continua na tela ("Sua provável
      faixa"). `PRECISO_SEM_RELACAO` e `semRelacao` passaram para `src/analysis/curva.ts` (o rápido também usa) e
      continuam exportados por `preciso.ts`.
    - **Efeito**: nos 300 históricos de ruído, a sugestão do rápido muda 0 vezes (antes, 22). Nos robôs, que sempre
      têm uma sensi melhor de verdade (`sim/rapido-com-curva.sim.ts` da bateria: 1 teste preciso e depois 1 rápido, 56
      testes por população), a sugestão muda em 0–7 testes e a perda média varia até +0,06 ponto (estreita 0,56 →
      0,55%; larga 0,59 → 0,59%; ótimo lento 1,16 → 1,22%; humana 0,70 → 0,70%), o mesmo tamanho de custo aceito na
      decisão 73.

75. **A 2ª rodada de cada dupla rende um pouco mais; o cálculo fica como está e o "Ver detalhes" avisa.**
    - **Problema** (revisão da lógica, 17/12): as duas rodadas de uma dupla jogam as bolas nos mesmos lugares. Nos 3
      testes precisos reais do autor (34 rodadas), o resíduo de cada rodada em relação à curva do próprio teste mostra
      +6,2% ± 3,7% na 2ª rodada da dupla (t = 1,67: decorar onde as bolas aparecem) e +8,5% ± 5,9% do começo ao fim do
      teste (t = 1,46: aquecimento). Nenhum dos dois é conclusivo, mas os dois são plausíveis.
    - **Efeito na sugestão** (bateria, `sim/ordem.sim.ts`, os efeitos injetados nos pontos dos robôs, 56 testes por
      população): a perda média não piora (estreita 1,26 → 1,03%; larga 1,07 → 0,98%; ótimo lento 1,12 → 1,01%;
      humana 1,70 → 1,45%, com os dois efeitos) e o desvio médio da sensi fica entre −4% e +7%, sem lado fixo. O teste
      adaptativo é sensível a qualquer perturbação: com só 0,2% injetado a sugestão final já muda mais de 3% em 8–23
      dos 56 testes, quase sempre dentro do platô. Os 6% e 8,5% ficam dentro dessa variação. A ordem que alterna a
      cada dupla já equilibra o efeito, então o cálculo não muda.
    - **Mudança** (`blocoComparacoes`, `src/ui/resultado.ts`): onde o efeito aparece é a frase de cada dupla. "Como o
      teste funciona" diz que a 2ª rodada ajuda um pouco e que por isso a ordem troca; numa dupla com vencedora, a
      frase diz se ela foi a 2ª rodada ("com as bolas já conhecidas, o que costuma ajudar um pouco") ou a 1ª ("a
      vantagem não veio de já conhecer as bolas").
    - Para rever com mais testes reais: se o efeito da 2ª rodada se confirmar maior (≥ 10%), vale estimá-lo no ajuste
      da curva (um termo "2ª da dupla") ou espelhar o roteiro na 2ª rodada.

76. **Numa mudança grande, o resultado do teste preciso pede ir aos poucos.**
    - **Problema** (17/12): num teste real, quem joga há anos numa sensi recebeu uma sugestão com o dobro dela. A
      conta estava certa para o que o teste mede (refeita com o efeito do mapa, sem as rodadas extremas, com a reação
      real e sem o aquecimento, o melhor ponto quase não mudou), mas o teste mede só a rapidez para acertar alvos
      parados. Spray, segurar ângulo e mira posicionada ficam de fora, e uma troca de 2× de uma vez joga fora a memória
      muscular.
    - **Mudança** (`proximoPassoRefino`, `src/ui/resultado.ts`): quando a sugestão é ≥ 30% mais rápida ou mais lenta
      que a sensi atual (`MUDANCA_GRANDE`), o quadro do próximo passo diz o tamanho da mudança, propõe um passo no
      meio do caminho (média geométrica: a metade da mudança em velocidade da mira) e depois a sugestão, refazendo o
      teste preciso a cada passo, e lembra o que o teste não mede. Quanto a sensi atual rendeu já aparecia no passo 3
      de "Por que este número?".
    - O cálculo da sugestão não muda; o teste rápido também não (ele já pede o teste preciso para confirmar).

77. **Valorant ao lado do CS2, com sensi, histórico e cores por jogo.**
    - **Pedido** (17/12): sugerir a sensi também no Valorant, escolhendo o jogo em botões com os ícones ao lado do
      nome, com as cores do Valorant e uma foto própria no fundo da página quando ele está aberto.
    - **Perfil** (`src/core/games/valorant.ts`, fontes em `docs/pesquisa.md` §3b): yaw 0,07, FOV 103° em 16:9,
      sensi 0,01–10 com 3 casas. O cálculo (cm/360, curva, teste preciso) não muda: já era por jogo. Novo campo
      `fov.esticado`: no Valorant o esticado não muda a imagem (fator de percepção 1); no CS2 continua como antes.
    - **Sensi por jogo**: a configuração guarda `sensPorJogo`; DPI e tela são os mesmos nos dois jogos. Ao abrir um
      jogo pela primeira vez o campo começa vazio e mostra a sensi do outro jogo convertida, com o botão "Usar".
    - **Histórico e curva separados por jogo** (escolha do usuário): o campo de visão diferente (90° × 103°) muda o
      tamanho das bolas, e cada jogo tem o seu hábito.
    - **Visual**: `:root[data-jogo='valorant']` troca só os tokens (vermelho #FF4655 de ação, ciano de escolha,
      marinho de fundo, creme de texto) e a foto de fundo. O teste de mira (mapas, bola, mira) é o mesmo nos dois
      jogos. Ícones do Simple Icons (CC0); rodapé "não afiliado à Valve nem à Riot Games". Contraste AA conferido nas
      telas do Valorant (o texto miúdo do botão vermelho fica com a tinta inteira).
    - A foto do Valorant, como a do CS2, é de terceiros: trocar antes de qualquer uso comercial.

78. **Site pronto para divulgar: páginas legais, fonte própria, prévia de link e cabeçalhos de segurança.**
    - **Privacidade e termos** (`privacidade.html`, `termos.html`, links no rodapé): o que fica no navegador, o
      feedback que só sai se a pessoa baixar e mandar, a hospedagem na Vercel e o botão "Apagar meus dados deste
      navegador" (apaga toda chave que começa com "sensilab"; LGPD). Contato pelas issues do repositório.
    - **Fonte no próprio site** (`@fontsource-variable/archivo`, OFL, eixos de peso e largura): sem Google Fonts,
      nenhuma visita manda o IP a terceiros e a página não depende de outro domínio.
    - **Prévia do link** (Open Graph e cartão do X, `public/og.png` 1200×630), ícone SVG e de iPhone, `canonical`,
      `robots.txt` e `sitemap.xml`.
    - **`vercel.json`**: CSP só com o próprio site (estilo inline permitido, usado em atributos `style`), sem iframe
      de outro site, `nosniff`, `Referrer-Policy`, `Permissions-Policy` e cache de 1 ano para `/assets` (nomes com hash).
      Conferido com a mesma CSP no build local: sem bloqueios.
