# Pesquisa — SensiLab CS2

> Os experimentos citados aqui (`sim/*.sim.ts`, `src/sim/`) ficam numa bateria de testes à parte, fora deste
> repositório, que usa o código do app como ele está aqui.

Data da pesquisa: 2026-12-14. Toda constante usada no código está listada aqui com fonte.

## 1. Fórmula de sensibilidade do CS2 (Source 2)

| Constante | Valor | Fontes |
|---|---|---|
| `m_yaw` (horizontal) | **0,022 °/count** (padrão) | [Liquipedia — Mouse Settings](https://liquipedia.net/counterstrike/Mouse_Settings), [CSDB — m_yaw](https://csdb.gg/command/m-yaw/), [TotalCSGO — m_yaw](https://totalcsgo.com/commands/myaw) |
| `m_pitch` (vertical) | **0,022 °/count** (padrão) | [CSDB — m_pitch](https://csdb.gg/command/m-pitch/), [TotalCSGO — m_pitch](https://totalcsgo.com/commands/mpitch) |

- Rotação por count do mouse: `graus = sensi × m_yaw`.
- Liquipedia: circunferência de giro = `360 / (CPI × sensi × m_yaw)` em **polegadas**.
- cm/360: `cm360 = 360 × 2,54 / (DPI × sensi × m_yaw)` — [CSDB cm/360 calculator](https://csdb.gg/cm360-calculator/).
  Checagem: 400 DPI, sensi 3,09 → 2,54·360 / (400·3,09·0,022) ≈ **33,6 cm** (mesmo valor listado pela CSDB).
- eDPI = `DPI × sensi` — [SteamDB eDPI calculator](https://steamdb.com/en/tools/edpi-calculator/cs2).

## 2. Resolução e 4:3 esticado

- A **resolução não altera** a rotação por count: o cm/360 é o mesmo em qualquer resolução.
- FOV do CS2: 90° horizontais definidos sobre uma base **4:3** e expandidos para telas mais largas (Hor+).
  - Vertical = 2·atan(tan(45°)·3/4) ≈ **73,74°**; em 16:9 nativo o horizontal ≈ **106,26°**.
  - Fontes: [Steam — discussão FOV 4:3](https://steamcommunity.com/app/730/discussions/0/541907867770099391), [Blur Busters — 16:9 em CS:GO](https://forums.blurbusters.com/viewtopic.php?p=6823), [mouse-sensitivity.com — how does FOV work](https://mouse-sensitivity.com/forums/topic/4463-how-does-fov-work), [CS2 FOV calculator](https://fovcalculator.netlify.app/games/cs2-fov-calculator).
- **4:3 esticado**: o jogo renderiza 90° horizontais e o monitor estica a imagem até 16:9. A rotação real
  (cm/360) é a mesma, mas na tela o movimento horizontal **parece ≈ 1,333× mais rápido** (16/9 ÷ 4/3), e os
  modelos ficam ~33% mais largos. É **percepção**, não mudança de sensibilidade.
  Fontes: [mouse-sensitivity.com — stretched res](https://www.mouse-sensitivity.com/forums/topic/6697-csgo-strecthed-res-sentitivity/), [Steam — discussão](https://steamcommunity.com/app/714010/discussions/0/4289187621809424581), [ProSettings — CS2 resolutions](https://prosettings.net/blog/cs2-resolutions/), [TurboSmurfs — best CS2 resolution](https://turbosmurfs.gg/article/best-cs2-resolution).
- 4:3 com bordas pretas: mesma imagem 4:3 (90° horizontal), sem esticar → velocidade visual igual à geometria real.

## 3. Raw input no CS2

- `m_rawinput` não existe mais no CS2 (console responde "Unknown command"); o jogo lê raw input sempre.
  Consequência: a aceleração/“velocidade do ponteiro” do Windows não afetam a mira; só DPI e sensi contam.
- Fontes (terceiros, não Valve): [CSDB — m_rawinput](https://csdb.gg/command/m-rawinput/), [CSDB — Does CS2 have raw input?](https://csdb.gg/does-cs2-have-raw-input/), [skin.land guia](https://skin.land/blog/cs2-raw-input-guide/).

## 3b. Valorant (decisão 77)

| Constante | Valor | Fontes |
|---|---|---|
| yaw (horizontal e vertical) | **0,07 °/count**, fixo (não há comando para mudar) | [CSDB — conversor CS2 → Valorant](https://csdb.gg/sensitivity-converter/cs2-to-valorant/), [Gfinity — Valorant mouse sensitivity](https://www.gfinityesports.com/valorant/valorant-mouse-sensitivity-guide-riot-overwatch-counter-strike-conversion-siege/) |
| FOV | **103° horizontais em 16:9**, travado | [setup.gg — FOV e resolução esticada](https://www.setup.gg/game/valorant/fov-stretched-resolution/), [mouse-sensitivity.com — Valorant locked FOV](https://www.mouse-sensitivity.com/forums/topic/8438-valorant-locked-fov/) |
| Sensi | **0,01 a 10**, até 3 casas, em Configurações → Geral → Mouse → "Sensibilidade: mira" | [Dot Esports](https://dotesports.com/valorant/news/best-valorant-sensitivity-settings-dpi), [Sportskeeda](https://sportskeeda.com/valorant/valorant-competitive-guide-2022-how-find-perfect-sensitivity), [Corsair — eDPI](https://www.corsair.com/explorer/tools/edpi/valorant-edpi-calculator/) |
| Pros | metade entre **eDPI 179 e 280**, mediana 218 (100 pros) → 47–73 cm/360, mediana 60 | [SteamDB — Valorant eDPI](https://steamdb.com/en/tools/edpi-calculator/valorant) (dados do ProSettings.net). Outra base (686 pros, mai/2026) dá mediana 240 = 54 cm/360: [TurboSmurfs](https://turbosmurfs.gg/?p=7691) |

- Conversão com o mesmo cm/360: sensi do Valorant = sensi do CS2 × 0,022 ÷ 0,07 (≈ ÷ 3,18).
- **Esticado**: as fontes concordam que 4:3 esticado não muda o FOV no Valorant (a imagem 16:9 é comprimida e
  esticada de volta), então o teste trata o esticado como imagem nativa na proporção do monitor
  ([Sportskeeda — FOV](https://sportskeeda.com/valorant/valorant-fov-guide-the-best-screen-settings-shooter-2023),
  [Dot Esports — stretched](https://dotesports.com/valorant/news/best-stretched-resolution-for-valorant)). Com barras
  pretas, as laterais são cortadas (mesmo vertical, horizontal menor), como no modelo Hor+.
- **Incerteza**: uma calculadora de FOV de terceiros diz que o 103° seria vertical; as outras fontes dizem
  horizontal em 16:9, que é o que o app usa. Em 16:10 o app supõe o mesmo vertical do 16:9 (Hor+); não achei fonte.
  Isso mexe só no tamanho das bolas na tela, não no cm/360.

## 4. Zoom

- `zoom_sensitivity_ratio` padrão **1,0** — [CSDB](https://csdb.gg/command/zoom-sensitivity-ratio/), [TotalCSGO](https://totalcsgo.com/commands/zoomsensitivityratio).
- Sensi com escopo ≈ `sensi × (FOV zoom ÷ FOV normal) × ratio` (FOV base 90) — [Reddit r/GlobalOffensive — how zoomed sensitivity works](https://redlib.ssps.io/r/GlobalOffensive/comments/3vxkav/how_zoomed_sensitivity_works).
  Os FOVs de escopo (40 / 15 / 10) vêm de posts da era CS:GO, sem documentação oficial. Por isso a app **só exibe** o ratio
  (não usa escopo no teste).

## 5. Métodos para achar sensibilidade

- **PSA (Perfect Sensitivity Approximation)**: ponto de partida = sensi em que uma passada inteira no mousepad gira 360°;
  depois ~7 rodadas comparando um valor maior e um menor e reduzindo o intervalo pela metade (busca binária).
  Método da comunidade, sem validação científica. Fontes: [ProSettings — How to find the best sensitivity](https://prosettings.net/blog/how-to-find-the-best-sensitivity), [PSA Method Tool](https://edpicalculator.netlify.app/tools/perfect-sensitivity-finder), [gamerhardware.org](https://gamerhardware.org/find-perfect-mouse-sensitivity/).
- **Estudo acadêmico**: Boudaoud et al., NVIDIA — *Mouse Sensitivity Effects in First-Person Targeting Tasks*
  ([arXiv 2203.12050](https://arxiv.org/abs/2203.12050)). Mostra que existe uma faixa de sensibilidade com bom desempenho
  e que extremos pioram tempo/precisão — base para o tradeoff overshoot (alta) × undershoot/correções (baixa).
- **Faixas de profissionais de CS2**:
  - SteamDB (dados ProSettings, 100 pros, dez/2026): eDPI médio 860, mediano 832; cm/360 mediano **51,7 cm**,
    metade dos pros entre **42,2 e 54,7 cm** — [SteamDB eDPI calculator](https://steamdb.com/en/tools/edpi-calculator/cs2).
  - ProSettings (920 jogadores, mai/2026): eDPI mediano 830, cm/360 médio ≈ 47 cm — [SteamDB artigo](https://www.steamdb.com/en/articles/cs2-best-settings-for-competitive).
  - CSDB (1.007 pros): eDPI mediano 800, média 849 — [CSDB pro player settings](https://csdb.gg/data/pro-player-settings/).
  - **CSDB (7 dez/2026, 818 pros ativos de 1.011)** — [pro-sensitivity](https://csdb.gg/data/pro-sensitivity/):
    eDPI mediano **800**, média 856, P25 **708**, P75 **960** (≈ 58,7 / 52,0 / 43,3 cm/360). 54% dos pros estão em
    800 ou menos; só 6% acima de 1.200. Por função: rifler 800 (P25–P75 680–920, n=526), AWPer **844** (800–1.000,
    n=143), IGL 804 (700–960, n=149). DPI: 400 = 47%, 800 = 46%, 1600 = 5%.
  - Tendência: a CSDB registra diariamente desde ago/2026 e a mediana ficou estável (~800); ainda não há dados para
    tendência de vários anos — [CSDB trends](https://csdb.gg/pro-players/trends/).
  - [Turbosmurfs (out/2026, 820 pros)](https://turbosmurfs.gg/article/best-cs2-mouse-settings) confirma mediana 800 e
    metade entre 704 e 960. Zoom: 7 de 9 pros conhecidos usam `zoom_sensitivity_ratio` 1,0.
  - Valor usado na app como referência: faixa **43,3–58,7 cm/360** (P25–P75 da CSDB, a maior amostra), mediana 52 cm.
    Antes era 42–55 cm (SteamDB, 100 pros).
  - Nenhuma das fontes traz entrevista de pro explicando *como* escolheu a sensi; não usei frases atribuídas a pros.

## 6. Limitações do navegador

- **Pointer Lock API** — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API). Sem pointer lock, a
  aceleração do SO se aplica.
- `requestPointerLock({ unadjustedMovement: true })` desliga a aceleração do SO (raw input) —
  [web.dev](https://web.dev/articles/disable-mouse-acceleration). Suporte ([caniuse](https://caniuse.com/mdn-api_element_requestpointerlock_options_unadjustedmovement_parameter)):
  Chrome/Edge 88+, Firefox 152+, Safari 18.4+ (macOS); iOS não. Detecção: a chamada retorna `Promise` e rejeita com
  `NotSupportedError` quando não há suporte (ex.: Linux no Chrome).
- **Escala de `movementX`**: há relatos de que o Chrome multiplica `movementX/Y` pelo `devicePixelRatio`
  ([w3c/pointerlock#42](https://github.com/w3c/pointerlock/issues/42), [lista W3C 2024](https://lists.w3.org/Archives/Public/public-webapps-github/2024Jan/0152.html)).
  Não há confirmação de correção. **Mitigação na app**: calibração opcional — o usuário arrasta o mouse uma distância
  física conhecida (ex.: 10 cm numa régua) e a app compara counts recebidos com `cm/2,54 × DPI`, obtendo um fator.
- **`pointerrawupdate`**: dispara com a frequência máxima (sem agrupamento) — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerrawupdate_event).
  Suporte no Chromium; no Firefox `movementX` nesse evento só funciona a partir da 148 ([bug 1987671](https://bugzilla.mozilla.org/show_bug.cgi?id=1987671)).
  Polling rate alto: sem fonte direta; com `pointerrawupdate` a soma dos deltas é a mesma, só a resolução temporal melhora.
  A app usa `pointerrawupdate` quando existir e cai para `mousemove` caso contrário (nunca os dois, para não contar duas vezes).

## 7. Projetos open source analisados (`./referencias/`, fora do git)

| Repo | Licença | O que aproveitar (só ideias, nenhum código copiado) |
|---|---|---|
| [freddysae0/threejs-aim-trainer](https://github.com/freddysae0/threejs-aim-trainer) | MIT | Estrutura Vite + TS + Three.js; câmera com objetos yaw/pitch aninhados. A sensi dele é arbitrária (`valor × 0.0002` rad/px) — não equivale a nenhum jogo, reforça a necessidade da conversão `sensi × m_yaw`. |
| [NVlabs/WebFPSci](https://github.com/NVlabs/WebFPSci) | MIT | Projeto da NVIDIA para experimentos de "feel" (FOV horizontal configurável, frame delay). Também usa `movementX × sensi` sem unidade física. Ideia aproveitada: FOV e sensi como parâmetros explícitos e registrar dados por alvo. |
| [xVoidByte/AimForge](https://github.com/xVoidByte/AimForge) | não verificada (não clonado) | Apenas referência de modos (flick, switching, tracking). |

## 8. Estudos sobre ganho do mouse e correções (base da lógica da sugestão)

### Boudaoud, Spjut, Kim (NVIDIA) — *Mouse Sensitivity Effects in First-Person Targeting Tasks*
[arXiv 2203.12050](https://arxiv.org/abs/2203.12050); versão de periódico: *IEEE Transactions on Games* 15(4), 2023,
DOI 10.1109/TG.2023.3293692.
- 13 jogadores de FPS (10–20 h/semana), 6 sensis fixas: **5, 10, 20, 40, 80 e 160 cm/360**, mais a sensi preferida de
  cada um; FOV 103°, 240 Hz, mouse a 3200 DPI (sem quantização); 500 alvos por sessão (metade descartada como adaptação).
- Faixa ótima em tempo e throughput: **0,45–1,8 °/mm = 20–80 cm/360** (um fator de 4, como em estudos de ponteiro).
  Todos os pares de sensis fora dessa faixa diferiram com significância (p < 0,001).
- A 5 cm/360 a taxa de acerto caiu de forma significativa (overshoot/precisão); a 160 cm/360 o giro fica lento.
- As sensis preferidas se concentraram perto de **30 cm/360**, e **muitos jogaram melhor numa sensi pré-escolhida do
  que na preferida** → justifica testar em vez de só copiar um número.
- Trocar de sensi durante o estudo não piorou o desempenho na média (alguns dos mais habilidosos pioraram um pouco).
- **Uso na app**: a sugestão não leva a sensi para fora de 20–80 cm/360 (`limitarFaixaOtima` em `suggest.ts`).

Detalhes do método e da análise (versão do periódico, [PDF dos autores](https://d1qx31qr3h6wln.cloudfront.net/publications/IEEE_T_Games__Mouse_Sensitivity.pdf?VersionId=dgFWwRKSaHqyCoJyPI1pI5aRzqkm9LmS)):
- **Escolha das sensis**: 6 níveis espaçados exponencialmente (dobrando) sobre a faixa das sensis de pros do
  prosettings.com (set/2020; CS:GO n = 397), escolhidos por serem números redondos em cm/360. A sensi preferida veio
  de uma tarefa anterior em que o jogador a ajustava livremente; ele não sabia que seria testada. Preferida na 1ª e
  na 8ª sessão, as 6 fixas no meio (32× de variação).
- **Tarefa**: alvo de referência para centralizar, Shift ativa o alvo (já visível) e o tempo conta só o movimento
  (sem reação nem busca visual); um clique por tentativa. Alvos de 0,57° a 9,15°, a 7–25°, dificuldade 0,83–5,5 bits.
  Pontuação: erro = 1,5 s (acerto típico 0,4–0,8 s), o que manteve o acerto acima de 85%.
- **Análise**: 1ª metade de cada sessão descartada (adaptação forte dentro da sessão); throughput = bits ÷ tempo;
  submovimentos segmentados com filtro passa-baixa de 7 Hz, início acima de 8°/s, fim abaixo de 4°/s, duração mínima
  de 80 ms.
- **Mecanismo**: com sensi baixa, o primeiro movimento fica mais lento (a mão não acompanha) e o tempo cresce de forma
  ~linear. Com sensi alta, a velocidade do primeiro movimento quase não muda, mas o **número de submovimentos cresce
  sempre com a sensi**, junto com pausas e verificação, e o tempo cresce de forma super-linear.
- **Dificuldade**: alvos difíceis (pequenos/longe) têm ótimo em sensi menor e punem mais a sensi errada; alvos fáceis
  favorecem sensi maior.
- **Uso na app** (decisões 52–56): correções viraram sinal de sensi alta; velocidade da mão no limite virou o sinal
  de sensi baixa; alvos pesam pela dificuldade; os 2 primeiros alvos ficam de fora; a pontuação do teste preciso
  desconta o tempo de reação e só escolhe um lado com diferença estatística (teste t).

### Casiez, Vogel, Balakrishnan, Cockburn (2008) — *The Impact of Control-Display Gain on User Performance in Pointing Tasks*
*Human–Computer Interaction* 23(3):215–250 ([PDF](https://www.gwern.net/doc/design/2008-casiez.pdf)).
- Ganho baixo piorou bastante o desempenho, por **velocidade máxima do braço (~1,5 m/s)** e **reposicionar o mouse**
  (clutching: até +124% de tempo com 24% de clutching).
- Ganho alto teve pouco efeito no tempo, mas **aumentou o overshoot** (e o overshoot cresce com a distância).
- **Uso na app**: confirma overshoot como sinal de sensi alta. Para sensi baixa, o sinal é lentidão/ter de "buscar" o
  alvo em vários movimentos, não um único undershoot.

### Elliott et al. (2004) e Roberts, Elliott, Burkitt — undershoot no movimento primário
[Roberts, Elliott & Burkitt, *Journal of Motor Behavior*](https://researchonline.ljmu.ac.uk/15895/) (revisão do tema).
- Modelo de minimização (Elliott et al. 2004): parar um pouco antes e corrigir **no mesmo sentido** custa menos tempo e
  energia do que passar e ter de **inverter** o movimento; por isso muita gente tende a parar antes do alvo.
- O próprio estudo de Roberts et al. encontrou pontos finais perto do centro (modelo otimizado de Meyer et al. 1988):
  a evidência é mista, então o efeito é tratado de forma moderada.
- **Uso na app**: o undershoot saiu da sugestão (decisão 60). No simulador, a fração de alvos com undershoot não tem
  relação com a distância até a sensi ótima: parar antes é estratégia, não sinal de sensi.

### O que não encontrei
- Estudos de 2024–2026 com sensis variadas em FPS que meçam overshoot por sensi. O estudo da NVIDIA continua sendo a
  principal fonte experimental.
- Entrevistas de pros de CS2 explicando o método de escolha da sensi.

## 9. Simulador de jogadores (validação da lógica)

Não há como medir o "ótimo verdadeiro" de um jogador real dentro do app, então a lógica foi testada com jogadores
simulados (`src/sim/`), com modelos clássicos de controle motor:
- **Ruído dependente do sinal** (Harris & Wolpert 1998; Meyer et al. 1988): o erro do movimento cresce com a
  velocidade; mais um piso de precisão, tremor de ~10 Hz e quantização em counts do mouse.
- **Submovimentos com perfil mínimo-jerk** (Flash & Hogan 1985), duração escolhida de forma ótima para o tamanho do
  alvo, e **velocidade máxima da mão** (Casiez et al. 2008).
- Calibração: a curva de desempenho × cm/360 reproduz o estudo da NVIDIA (platô ~20–80 cm, acerto caindo a 5 cm,
  correções crescendo com a sensi, giro limitado pela mão a 160 cm).

O que os experimentos (`sim/*.sim.ts`) mostraram:
- Sinais que acompanham a distância até o ótimo: inclinação pico × distância (correlação −0,72), fração com
  overshoot (−0,61), correções (−0,57), cliques fora (−0,42). Undershoot: ~0. Tremor/inversões: correlação alta, mas
  causada pelo tremor e saturada em qualquer sensi.
- A regra antiga deixava ~50% dos casos fora do platô mesmo depois de várias rodadas (decisões 59–62).
- Limites: o simulador não tem tracking, fadiga, aprendizado ao longo de dias nem a diferença entre o teste e o jogo.
  Os números comparam regras; a validação final tem de vir de jogadores reais.

### Comparação com gravações reais (dez/2026, decisão 63)
Um jogador (autoavaliado um pouco acima da média, 800 DPI, sensi 1,3 = 40 cm/360, 4:3 esticado) gravou 1 teste
preciso e 3 rápidos com a trajetória completa (`src/dev/gravacao.ts`, só em `npm run dev`). Bateu com o simulador:
tempo por alvo (~630 ms), reação (~180–200 ms), overshoot (~20–35% dos alvos). Não bateu:
- **Cliques fora**: 20–36% dos cliques, em qualquer sensi (35,6 e 53,6 cm iguais), a maioria nos alvos pequenos. Os
  jogadores simulados conferiam antes de clicar (~1%). O simulador ganhou "pressa no clique" e passou a dar 18–35%.
- **Inclinação pico × distância**: 0,4–0,8 com a mão a 20–40 cm/s, longe do limite; no simulador 1,0–1,6. Depois da
  pressa no clique, o ajuste deu peso ~0 a ela.
- **Tracking**: ~2° de atraso em todas as rodadas, com qualquer sensi; o tempo no alvo variou de 5% a 67%.
- Correções por alvo (~0,9 contra ~0,4) e caminho da mira (~1,5–2× o ideal contra ~1,2×) maiores que no simulador.

Com a regra anterior, o mesmo jogador em 1,46 recebeu "manter" num teste e "reduzir para 0,97" no outro, por causa
dos cliques fora. Com a regra corrigida, os dois testes em 1,46 dão "manter", o teste em 0,97 sugere 1,27 e o teste
preciso fica em 1,3. É uma pessoa só: mais gravações devem confirmar.

## 10. Pontos em comum entre os estudos (base da regra atual)

Revisão de dez/2026. Fontes lidas por inteiro: Boudaoud et al. (NVIDIA, versão de periódico e de conferência),
Casiez et al. 2008, Roberts/Elliott (minimização × submovimentos otimizados) e a dissertação de Boyacioglu (METU
2024). Lidas no corpo do artigo (sem PDF): Warburton et al. 2023. Só o resumo (o texto completo não estava acessível):
Pang, Goonetilleke & Hoffmann 2019; Bohan et al. 2003; Jellinek & Card 1990.

### Novas fontes
- **Boyacioglu (2024), dissertação de mestrado, METU** — *Understanding precision: an analysis of mouse sensitivity,
  DPI, and role preferences through Fitts's law in Overwatch 2*
  ([PDF](https://open.metu.edu.tr/bitstream/handle/11511/110039/Fehmi%20Boyacioglu%20Thesis%2020240624.pdf)).
  545 pros de Overwatch 2 (dados do ProSettings/Liquipedia). DPI e sensi do jogo têm correlação negativa
  (r = −0,31; −0,41 em DPS, −0,42 em suporte): quem sobe o DPI baixa a sensi, ou seja, os pros mantêm o giro
  (eDPI) numa faixa. A função no time e o tipo de arma quase não mudam a sensi (η² ≤ 0,015; só tank × suporte
  diferiu no post hoc). **Não mede desempenho**: só configura preferências.
- **Warburton et al. (2023), *PNAS Nexus*** — *Kinematic markers of skill in first-person shooter video games*
  ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC10411933/)). 50 + 86 pessoas num jogo de mira no navegador.
  Mirar com a câmera (como no FPS) segue os mesmos princípios do ponteiro: trajetos retos, velocidade de pico
  crescendo com a distância, Fitts válido. O tempo caiu 317 ms em 20 rodadas, a maior parte nas 5 primeiras. Tempo
  de correção e de "clique parado no alvo" (dwell) explicam boa parte da diferença de habilidade e melhoram com
  treino. A sensi não foi variada.
- **Pang, Goonetilleke & Hoffmann (2019), *IEEE THMS*** ([IEEE](https://ieeexplore.ieee.org/document/8827288),
  resumo): o ganho ótimo depende da distância (2,4 para 100 mm; 14,5 para 200 e 400 mm): movimentos maiores pedem
  ganho maior.
- **Bohan et al. (2003), *HFES*** (resumo): com o alvo menor (1,5 mm) o tempo **sobe** com o ganho; com o maior
  (12 mm) **desce**. Alvo pequeno pede ganho menor.
- **Jellinek & Card (1990), *CHI*** (resumo, via Casiez 2008): nenhum ganho bateu o mouse padrão; dentro da faixa
  normal o ganho quase não importa.
- Fora: Aiming.pro diz que "milhões de sessões" apontam 28–43 cm/360, mas sem método publicado (só citado como
  alegação). Estudos de pulso × braço (CHI 2024) e o modelo de mira de Yoon et al. (IJHCS 2025) não puderam ser
  lidos (acesso bloqueado / arquivo grande demais).

### O que as fontes têm em comum

| # | Ponto em comum | Fontes que concordam | Como entra na regra |
|---|---|---|---|
| 1 | Existe uma **faixa larga e quase plana** de sensi boa; dentro dela o ganho quase não muda o desempenho | NVIDIA (20–80 cm, janela de 4×), Casiez (curva em "L": pouco efeito até chegar nos limites humanos), Jellinek & Card, Lin et al. 1992 (curva em U) | Estimativa centrada em 40 cm/360 (centro geométrico de 20–80) e zona de "manter" de ±15%; trava em 20–80 |
| 2 | **Sensi alta demais = mais overshoot e mais correções**, pior em alvos pequenos/difíceis | Casiez (overshoot cresce com o ganho e com a dificuldade), NVIDIA (correções crescem sempre com a sensi; alvo difícil pede sensi menor), Bohan (alvo pequeno: tempo sobe com o ganho), Pang | Overshoot ponderado pela dificuldade de Fitts de cada alvo é o sinal de sensi alta. Correções não acrescentaram nada no simulador e oscilaram nas gravações |
| 3 | **Sensi baixa demais = limite da mão** (velocidade ~1,5 m/s) e de espaço no mousepad | Casiez (velocidade máxima e reposicionar o mouse), NVIDIA (1º movimento mais lento, tempo cresce de forma linear), Pang (distâncias grandes pedem ganho maior) | Trava de 80 cm/360 (um giro de 180° a 80 cm já pede 40 cm de mão) e regra fixa: com a mão a mais de 100 cm/s nos flicks, a sugestão nunca é reduzir. Como termo da estimativa ela ganhou peso com o sinal trocado no simulador (mão rápida = braço rápido, não braço no limite) e ficou de fora |
| 4 | **Adaptação rápida** dentro da sessão; trocar de sensi não deixa sequela | NVIDIA (descartou metade das tentativas; sem "memória muscular" de longo prazo), Warburton (maior parte da melhora nas 5 primeiras rodadas), Casiez (aprendizado nos 2 primeiros blocos) | Aquecimento descartado; recomendação de 2 testes; passo grande permitido |
| 5 | **Parar antes do alvo é estratégia**, não sinal de sensi | Elliott 2004 (minimização), Roberts (pontos finais no centro, velocidade ajustada ao próprio ruído) | Undershoot fora da regra |
| 6 | Pros convergem para uma **faixa de giro**, ajustando DPI e sensi juntos, e a função muda pouco | CSDB (818 pros: 43–59 cm), Boyacioglu (545 pros de OW2), NVIDIA (preferências ~30 cm, quase todas dentro de 20–80) | Faixa dos pros mostrada como referência, não como alvo |
| 7 | Correções e clique antes da hora são **habilidade/treino** e variam por pessoa | Warburton (correção e dwell melhoram com treino), gravações reais deste projeto | Cliques fora, correções e tracking ficam no resumo, fora da estimativa |

Onde as fontes **não** concordam (e por isso não viram regra): o valor exato do centro (NVIDIA ~30–40, pros ~52,
Aiming.pro 28–43) e o papel do undershoot (minimização × submovimentos otimizados).

### Teste das hipóteses no simulador (`sim/consenso.sim.ts`)
Ajuste na população larga (seed 42), validação em três outras (larga, estreita e com ótimo lento), 2 testes rápidos:

| Conjunto | Perda média (larga / estreita / lenta) | No platô |
|---|---|---|
| centro + overshoot (regra anterior) | 1,9% / 2,1% / 5,3% | 75% / 70% / 55% |
| centro + overshoot ponderado (**regra atual**) | 2,0% / 2,1% / 5,3% | 75% / 70% / 55% |
| centro + overshoot ponderado + correções | 2,0% / 2,3% / 5,2% | 75% / 65% / 58% |
| só fora de 20–80 + overshoot ponderado + mão | 3,5% / 3,1% / 6,5% | 53% / 55% / 55% |

- Os sinais extras do consenso (ponderar pela dificuldade, correções, mão) empatam com a regra anterior: ficaram
  pelo embasamento (ponderação) ou como trava (mão), não por ganho medido.
- **Tirar a referência do centro piora** em todas as populações, inclusive na de ótimo lento: dentro do platô os
  sinais de uma rodada sozinhos não acham o ótimo de cada pessoa.
- **Juntar dois testes na mesma sensi** quase não reduz o erro (0,613 → 0,608 log2): o erro vem da diferença entre
  pessoas, não do ruído da rodada. Por isso o app não combina testes repetidos.
- O centro em 40 cm (e não 52, mediana dos pros) é porque 40 vem de desempenho medido (NVIDIA) e 52 de preferência; o
  próprio estudo da NVIDIA mostrou que a preferência não acerta melhor que a faixa geral.

### O ponto fraco: quem tem o ótimo lento
Na população simulada com ótimo lento, a perda vinha quase toda da regra, não da trava (decisão 65). Nem a
resolução da mão (Casiez) nem a velocidade da mão, numa rodada ou em duas, conseguiram separar essas pessoas sem
piorar as outras. O que funcionou foi medir melhor o desempenho em si, o método da NVIDIA: o teste preciso passou a
comparar cada alvo com ele mesmo nas duas sensis (teste t pareado).

### Curva pessoal (decisão 66)
Juntando os alvos de vários testes, o app ajusta o desempenho de cada jogador em função do cm/360 (parábola em log,
como a curva em U/L dos estudos) e mostra o pico e o platô dele. É o mesmo princípio do estudo da NVIDIA (medir o
desempenho em vários ganhos), mas com o histórico de uma pessoa. A curva só muda a sugestão quando tem 95% de
certeza; senão, é informação.

## Tempo de reação (aba "Tempo de reação")

| Valor | Uso na app | Fonte |
|---|---|---|
| Mediana 273 ms, média 284 ms (teste de reação simples) | Referência principal | Human Benchmark, citado por [Insider Gaming](https://insider-gaming.com/what-is-reaction-time-and-does-it-make-you-better-at-cs2-or-valorant/) e [Blur Busters](https://www.blurbusters.com/human-reflex-input-lag-and-the-limits-of-human-reaction-time/2/) (≈ 270 ms, inclui input lag) |
| ~400 ms por alvo (Aim Trainer) | Referência para "tempo até o clique" | Human Benchmark, segundo [Insider Gaming](https://insider-gaming.com/what-is-reaction-time-and-does-it-make-you-better-at-cs2-or-valorant/). **Fonte secundária**: não consegui confirmar na página do Human Benchmark |
| Semi/pros de CS 88,94 ms mais rápidos que iniciantes (tarefa de escolha com 2 opções) | Texto informativo | [Univ. de Sheffield](https://sheffield.ac.uk/news/counter-strike-players-faster-decision-making-study-shows), publicado no *Journal of Experimental Psychology: Human Perception and Performance*. Estudo transversal; não dá um valor absoluto para pros |

Não usei valores do tipo "pros de CS2 reagem em 150–180 ms": aparecem em blogs de sites de teste de reação, sem
método nem dados publicados.

Os números de referência incluem a latência do mouse, do sistema e do monitor de quem fez o teste, como o nosso
teste. A comparação é aproximada: no Human Benchmark a resposta é um clique quando a tela muda de cor; aqui a
"reação" é o início do movimento do mouse em direção a um alvo em posição aleatória.
