# SensiLab CS2

Aplicação web para encontrar sua sensibilidade no **Counter-Strike 2** a partir de um teste de mira de 20 alvos (cerca de 20 segundos).
Você informa a sensi, o DPI e a resolução; a app reproduz no navegador a mesma rotação de câmera do jogo, mede como
você mira (overshoot, undershoot, correções) e sugere um ajuste com a explicação do porquê.

A arquitetura permite adicionar outros jogos (Valorant, Apex...) criando um novo perfil em `src/core/games/`.

## Como rodar

Requisitos: Node.js 18+.

```bash
npm install
npm run dev        # abre em http://localhost:5173
```

Outros comandos:

```bash
npm test           # testes unitários (Vitest)
npx tsc --noEmit   # checagem de tipos
npm run build      # build de produção em dist/
npm run preview    # serve o build
```

Use **Chrome ou Edge** no desktop. O teste usa Pointer Lock com `unadjustedMovement` (raw input, sem a aceleração do
sistema). Em outros navegadores a app avisa e marca o resultado como de baixa confiança.

## Como usar

1. Na aba **Sensibilidade**, informe sua sensi atual, o DPI (400, 800, 1200, 1600 ou outro), o formato da tela e a
   resolução do jogo. O teste se ajusta a qualquer monitor: 16:9, 16:10, ultrawide, 4:3, 5:4.
2. **Teste rápido (20 alvos)**: um pop-up explica as bolas (Começar / Voltar); depois clique na tela para começar.
   São 20 bolas vermelhas (13 grandes e depois 7 menores; o tamanho só muda depois de um acerto): mire e clique.
   Cliques fora contam na precisão. Esc cancela. (A bola amarela de acompanhar saiu dos testes: não entrava no
   cálculo e era difícil de seguir no navegador; veja a decisão 67.)
3. **Resultado**: a sensi para colocar no jogo, com o comando `sensitivity X` pronto para copiar, uma frase com o
   motivo e o seu **tempo de reação**, medido nos próprios flicks e comparado com a média das pessoas (273 ms).
4. **Teste preciso (~3 min)**: 7 etapas de 2 rodadas (uma sensi menor e outra maior), cada rodada com 14 bolas
   vermelhas. Depois de cada etapa a próxima vai para perto do seu melhor provável, e um teste só já chega à
   sugestão que antes pedia 3 testes seguidos. Só se a sugestão ficar decidida antes do fim (quase nunca: certeza
   total), o teste oferece terminar ali; o padrão é continuar, porque as rodadas que faltam afinam a faixa.
   O resultado é escrito para quem nunca ouviu falar em sensi: diz o que é sensi, como colocar no jogo e, em
   "Por que este número?", três passos (o que foi jogado, o que foi medido e a conclusão). O gráfico usa palavras
   ("mira mais lenta / mais rápida", "melhor / pior") em vez de porcentagens, e as comparações rodada a rodada
   ficam em "Ver detalhes do teste".
5. **Sensi média**: com 2 ou mais testes, "Seus testes" mostra uma média ponderada das sensis recomendadas nos últimos
   10 testes. Os testes precisos e os de melhor desempenho pesam mais (passe o mouse num teste para ver o peso dele).

O DPI nunca muda nos testes: só a sensibilidade é ajustada.

O teste roda num quadro 2D leve (sem 3D e sem bibliotecas: só HTML/CSS e Web Audio), pensado para Chrome, Edge, Brave e
Firefox. Cada rodada usa um de 5 presets de treino (Horizontal, Diagonais, Longe, Perto, Misto), e o mesmo preset nunca
se repete em sequência. Um som curto toca a cada acerto (botão de som no topo).

Atalhos no resultado: **Espaço** faz a ação principal e **R** repete com a mesma sensi.

Na aba **Reação**, clique em 20 bolas vermelhas que aparecem em lugares e momentos aleatórios (pode mexer o mouse à
vontade enquanto espera). A app mostra seu tempo
de reação e compara com a média das pessoas (273 ms, Human Benchmark).

Se o mouse parecer rápido ou lento demais no teste (telas com zoom do Windows em 125% ou 150%), use a calibração no
fim da tela de configuração.

A interface mostra só o que o jogador precisa. Os detalhes técnicos (cm/360, FOV, fontes) estão abaixo e em `docs/`.

## Fórmulas

Constantes e fontes completas em [`docs/pesquisa.md`](docs/pesquisa.md).

| Grandeza | Fórmula |
|---|---|
| Graus por count | `sensi × m_yaw`, com `m_yaw = m_pitch = 0,022` |
| eDPI | `DPI × sensi` |
| cm/360 | `360 × 2,54 / (DPI × sensi × 0,022)` |
| Sensi a partir de cm/360 | `360 × 2,54 / (cm360 × DPI × 0,022)` |
| FOV vertical (Hor+) | `2·atan(tan(90°/2) / (4/3)) ≈ 73,74°` |
| FOV horizontal | `2·atan(tan(73,74°/2) × proporção)` → 90° em 4:3, ≈ 106,26° em 16:9 |
| Percepção no esticado | `proporção do monitor / proporção renderizada` → 1,333× para 4:3 em 16:9 |

No navegador, cada evento de mouse gira a câmera em `movementX × sensi × 0,022 × fator de calibração` graus, que é a
mesma regra do jogo. O DPI não entra na rotação, porque o navegador já entrega counts; ele só é usado para eDPI,
cm/360 e calibração.

A resolução **não** muda a sensibilidade real (cm/360). O 4:3 esticado só muda a **percepção**: a imagem é esticada
para os lados, então o movimento horizontal parece mais rápido.

## Como a sugestão é calculada

A lógica usa só o que os estudos têm em comum (tabela completa em [`docs/pesquisa.md`](docs/pesquisa.md), seção 10):

- **Faixa larga e plana**: entre 20 e 80 cm/360 o desempenho quase não muda (NVIDIA, Casiez, Lin, Jellinek & Card).
  A distância até 40 cm/360, o centro dessa faixa, é o que mais pesa, e a sugestão nunca sai dela.
- **Sensi alta = overshoot** (passar da borda do alvo), pior nos alvos difíceis (Casiez, NVIDIA, Bohan, Pang): cada
  alvo pesa pela sua dificuldade de Fitts. Quase nunca passar indica que dá para subir.
- **Sensi baixa = mão no limite** (~1,5 m/s, Casiez; NVIDIA): se a mão passa de 1 m/s nos flicks, a sugestão nunca é
  reduzir.
- **Adaptação rápida** (NVIDIA, Warburton et al. 2023): os 2 primeiros alvos ficam de fora.
- **Cliques fora**, **correções** e **atraso no tracking** aparecem no resultado, mas não mudam a sugestão: nas
  gravações de teste eles foram iguais em qualquer sensi e melhoram com treino (são hábitos do jogador).

Isso vira uma estimativa de quanto o cm/360 está longe do seu ótimo. O ajuste por rodada vai até **dobrar ou cortar
pela metade** a sensi, e abaixo de ~15% a sugestão é manter. Os pesos foram ajustados e validados com jogadores
simulados (numa bateria de testes à parte, fora deste repositório) e conferidos com gravações reais: partindo de 8 a 150 cm/360, 2 testes rápidos levam
75–88% dos casos para o platô de desempenho do próprio jogador, com perda média de ~2%.

Regras baseadas em estudos (detalhes em [`docs/pesquisa.md`](docs/pesquisa.md), seção 8):

- **Undershoot não conta**: parar antes e corrigir no mesmo sentido é estratégia, não sinal de sensi (Elliott et al.
  2004; no simulador ele não tem relação com a sensi ótima). Casiez et al. 2008 mostra que sensi alta aumenta o
  overshoot.
- **Faixa ótima de 20–80 cm/360** (estudo da NVIDIA, IEEE Transactions on Games 2023): a sugestão nunca leva a sensi
  para fora dela. Do mesmo estudo: o número de correções cresce sempre com a sensi, e sensi baixa aparece como giro
  limitado pela velocidade da mão.
- **Teste preciso (adaptativo, decisões 69, 70 e 71)**: 7 etapas; cada uma joga sensi ÷ r e × r em volta de um centro.
  A 1ª, com r = 2,4, em volta do melhor provável dos testes anteriores (ou da sensi atual); as seguintes em volta do
  pico da curva refeita com as rodadas já jogadas, com r maior quando o pico ainda é incerto (1,5 a 2,6). A pontuação usa o tempo de movimento: desconta uma reação fixa de 250 ms, porque a reação detectada em cada bola atrasa mais em sensi baixa e entortava a curva. No fim, a sugestão anda
  da sensi atual na direção do pico, numa fração igual à certeza de que a sensi atual está fora da faixa boa
  (mudanças menores que 3% viram "mantenha"). É o caminho para quem tem o ótimo fora do comum, porque mede o
  desempenho direto e não depende da faixa de 20–80 cm/360.
- **Curva pessoal**: cada teste guarda os pontos de cada alvo, e o app junta os testes recentes numa curva de
  desempenho × cm/360 do próprio jogador, mostrada no resultado com a faixa de sensi: o trecho contínuo a ≥ 97%
  do melhor em volta do pico, com no máximo ±15% de sensi (decisão 68). A sensi sugerida sempre fica dentro dela: a
  janela de ±15% desliza dentro desse trecho até conter a sugestão (decisão 72). Um teste preciso já basta para ela
  aparecer.
  A curva parte de uma forma conhecida (a curvatura típica e um pico perto de 40 cm/360, que só pesam quando os
  dados não dizem nada), então 6 rodadas medem onde fica o pico em vez da forma inteira, e alvos muito fora da
  rodada (uma distração) são aparados. No teste rápido ela só muda a sugestão com 95% de certeza. Detalhes em
  `docs/decisoes.md` (66, 68, 69).
- Referência dos pros de CS2: metade central entre **43–59 cm/360** (CSDB, 818 pros, dez/2026), mostrada só como
  comparação. Pesos e limiares estão em [`docs/decisoes.md`](docs/decisoes.md) e em `src/analysis/suggest.ts`.

## Estrutura

```
src/core/        conversões puras (sensibilidade, FOV) e perfis de jogos
src/aim/         teste de mira: input (pointer lock), quadro 2D, som, roteiro por alvos e presets, sessão
src/analysis/    métricas por alvo/tracking e algoritmo de sugestão/refino
src/ui/          telas (configuração, resultado), régua, gráfico
src/reaction/    teste de tempo de reação (sorteio, detecção, estatísticas)
src/storage/     histórico e preferências no localStorage
tests/           testes Vitest
docs/            pesquisa (com fontes) e registro de decisões
```

Para adicionar um jogo, crie um `GameProfile` (yaw/pitch, modelo de FOV, limites de sensi) em `src/core/games/`,
registre-o em `src/core/games/index.ts` e documente as constantes, com fonte, em `docs/pesquisa.md`.

## Limitações conhecidas

- O navegador **não reproduz 100% o jogo**: input lag, frame pacing, modelos de jogadores, recoil e movimentação são
  diferentes. Use a sugestão como ponto de partida e confirme jogando.
- Sem `unadjustedMovement` (Firefox < 152, Safari < 18.4, Chrome no Linux), a aceleração do sistema pode distorcer o
  teste.
- Há relatos de que o Chrome escala `movementX` pelo `devicePixelRatio`. Isso não está confirmado para todas as versões;
  a calibração opcional corrige.
- Uma rodada de 20 alvos tem poucas amostras. Por isso a sugestão é conservadora e vem com nível de confiança; faça 2 ou 3
  rodadas ou use o refino.
- Os pesos do algoritmo são **heurísticos**: a direção de cada sinal vem da literatura (NVIDIA, Casiez, Elliott), mas os
  valores numéricos não foram validados experimentalmente com jogadores.
- `zoom_sensitivity_ratio` é só registrado; o teste não tem escopo.

## Fontes principais

- Liquipedia, [Mouse Settings](https://liquipedia.net/counterstrike/Mouse_Settings)
- CSDB: [m_yaw](https://csdb.gg/command/m-yaw/), [m_pitch](https://csdb.gg/command/m-pitch/), [calculadora de cm/360](https://csdb.gg/cm360-calculator/), [raw input no CS2](https://csdb.gg/does-cs2-have-raw-input/)
- SteamDB, [eDPI calculator / dados ProSettings](https://steamdb.com/en/tools/edpi-calculator/cs2)
- web.dev, [Disable mouse acceleration](https://web.dev/articles/disable-mouse-acceleration)
- MDN, [Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API)
- Boudaoud et al. (NVIDIA), [Mouse Sensitivity Effects in First-Person Targeting Tasks](https://arxiv.org/abs/2203.12050)
- Casiez et al. (2008), [The Impact of Control-Display Gain on User Performance in Pointing Tasks](https://www.gwern.net/doc/design/2008-casiez.pdf)
- Roberts, Elliott & Burkitt, [Optimization in manual aiming](https://researchonline.ljmu.ac.uk/15895/) (undershoot e modelo de minimização)
- CSDB, [What Sensitivity Do CS2 Pros Actually Use?](https://csdb.gg/data/pro-sensitivity/)

A lista completa está em [`docs/pesquisa.md`](docs/pesquisa.md). Projetos consultados como referência (sem código
copiado): [threejs-aim-trainer](https://github.com/freddysae0/threejs-aim-trainer) (MIT) e
[WebFPSci](https://github.com/NVlabs/WebFPSci) (MIT).

Este projeto não tem relação com a Valve nem com outros aim trainers.

## Créditos de imagem

A foto de fundo da interface (`src/assets/fundo-app.webp`) é da **[HLTV.org](https://www.hltv.org/)**, e todos os
direitos pertencem à HLTV e aos fotografados. A marca da HLTV na foto fica sempre visível no canto inferior esquerdo
da tela, sem alteração, como crédito. Ela está aqui só como inspiração visual durante o desenvolvimento: não
é de uso livre e será trocada antes de qualquer uso público ou comercial. Este projeto não tem relação com a HLTV.
