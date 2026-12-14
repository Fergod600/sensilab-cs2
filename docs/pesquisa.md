# Pesquisa — SensiLab CS2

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
  - Valor usado na app como referência: faixa **42–55 cm/360** (metade central dos pros, SteamDB/ProSettings).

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
