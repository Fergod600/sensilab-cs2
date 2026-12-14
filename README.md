# SensiLab CS2

Aplicação web para encontrar sua sensibilidade no **Counter-Strike 2** a partir de um teste de mira de 15 segundos.
Você informa a sensi, o DPI e a resolução; a app reproduz no navegador a mesma rotação de câmera do jogo, mede como
você mira (overshoot, undershoot, correções, tracking) e sugere um ajuste com a explicação do porquê.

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

1. **Configuração**: informe a sensi do CS2, o DPI (400, 800, 1200, 1600 ou outro), a proporção (16:9, 4:3 esticado, 4:3 com bordas...) e a resolução.
   A app mostra eDPI, cm/360 e o campo de visão, além de uma régua com a faixa usada pelos profissionais.
2. **Teste (15 s)**: clique na tela para capturar o mouse; depois de uma contagem de 3 s, aparecem flicks (0–7 s), micro-ajustes (7–11 s) e um alvo em
   movimento para tracking (11–15 s). Clique nos alvos o mais rápido e preciso que puder. Esc cancela.
3. **Resultado**: sensi recomendada, faixa, cm/360, explicação em texto e gráfico por alvo. O histórico fica no
   `localStorage` do navegador.
4. **Refinar (opcional, ~1 min)**: 3 etapas de 2 rodadas curtas (9 s), comparando uma sensi menor e outra maior
   (±15%, depois ±7,5% e ±3,75%), no estilo PSA. O DPI fica fixo; só a sensibilidade muda.

No teste, a **bola vermelha** é para mirar e clicar. A **bola amarela** aparece no fim: não clique, só mantenha a mira
em cima dela enquanto ela anda (tracking).

O resultado mostra o número para colocar no jogo e o comando `sensitivity X` pronto para copiar.

### Aba Tempo de reação

20 círculos vermelhos aparecem um de cada vez em posições aleatórias, com uma pausa aleatória (0,4–1,4 s) entre
eles. A app mede o **tempo de reação** (do alvo aparecer até o mouse começar a se mover) e o **tempo até o clique**, e
compara com a mediana de 273 ms do Human Benchmark e com ~400 ms do Aim Trainer. Fontes em
[`docs/pesquisa.md`](docs/pesquisa.md#tempo-de-reação-aba-tempo-de-reação).

Calibração opcional: se a tela usa escala (125%, 150%) ou o navegador escala o movimento do mouse, abra
“Calibrar o movimento do mouse”, arraste 10 cm numa régua e a app corrige o fator.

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

Para cada alvo, a trajetória da mira é projetada no eixo que vai da posição inicial até o alvo:

- **Overshoot** (passou da borda do alvo) e **tremor perto do alvo** indicam sensi **alta**.
- **Undershoot** (o movimento principal parou antes do alvo) seguido de **várias correções** indica sensi **baixa**.
- No tracking, ficar **adiantado** em relação ao alvo indica sensi alta, e **atrasado** indica sensi baixa.

Esses sinais viram um viés entre −1 e +1. O ajuste é de no máximo **±15% por rodada**, e o resultado vem como faixa mais
valor recomendado. Pesos e limiares estão em [`docs/decisoes.md`](docs/decisoes.md) e em `src/analysis/suggest.ts`.

## Estrutura

```
src/core/        conversões puras (sensibilidade, FOV) e perfis de jogos
src/aim/         teste de mira: input (pointer lock), cena Three.js, roteiro de 15 s, sessão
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
- Uma rodada de 15 s tem poucas amostras. Por isso a sugestão é conservadora e vem com nível de confiança; faça 2 ou 3
  rodadas ou use o refino.
- Os pesos do algoritmo são **heurísticos**: são baseados na relação entre overshoot/undershoot e sensibilidade
  descrita na literatura (arXiv 2203.12050), mas não foram validados experimentalmente.
- `zoom_sensitivity_ratio` é só registrado; o teste não tem escopo.

## Fontes principais

- Liquipedia, [Mouse Settings](https://liquipedia.net/counterstrike/Mouse_Settings)
- CSDB: [m_yaw](https://csdb.gg/command/m-yaw/), [m_pitch](https://csdb.gg/command/m-pitch/), [calculadora de cm/360](https://csdb.gg/cm360-calculator/), [raw input no CS2](https://csdb.gg/does-cs2-have-raw-input/)
- SteamDB, [eDPI calculator / dados ProSettings](https://steamdb.com/en/tools/edpi-calculator/cs2)
- web.dev, [Disable mouse acceleration](https://web.dev/articles/disable-mouse-acceleration)
- MDN, [Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API)
- Boudaoud et al. (NVIDIA), [Mouse Sensitivity Effects in First-Person Targeting Tasks](https://arxiv.org/abs/2203.12050)

A lista completa está em [`docs/pesquisa.md`](docs/pesquisa.md). Projetos consultados como referência (sem código
copiado): [threejs-aim-trainer](https://github.com/freddysae0/threejs-aim-trainer) (MIT) e
[WebFPSci](https://github.com/NVlabs/WebFPSci) (MIT).

Este projeto não tem relação com a Valve nem com outros aim trainers.
