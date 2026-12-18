# SensiLab

Site que sugere a sensibilidade do mouse no **Counter-Strike 2** e no **Valorant** a partir de um teste de mira no
navegador (o jogo se escolhe nos botões ao lado do nome, no topo). Você
informa a sensi, o DPI e a tela do jogo; o site gira a mira com a mesma regra do jogo, mede como você acerta as
bolas em sensis diferentes e mostra qual sensi colocar, com o motivo em linguagem simples.

No ar em https://sensilabfps.vercel.app (publicado a cada push no `master`).

## Como rodar

Requisitos: Node.js 18+.

```bash
npm install
npm run dev        # abre em http://localhost:5173
```

Outros comandos:

```bash
npm test           # testes (Vitest)
npx tsc --noEmit   # checagem de tipos
npm run build      # build de produção em dist/
npm run preview    # serve o build
```

Use **Chrome ou Edge** num computador. O teste usa Pointer Lock com `unadjustedMovement` (raw input, sem a
aceleração do sistema). Em outros navegadores o site avisa e marca o resultado como de baixa confiança. No celular
ele só avisa que o teste precisa de mouse e de um computador.

## Como usar

### Aba Sensibilidade

1. Informe a sensi atual, o DPI (400, 800, 1200, 1600 ou outro) e o formato e a resolução do jogo (16:9, 16:10,
   ultrawide, 4:3, 5:4; o 4:3 esticado também). Se o mouse parecer rápido ou lento demais no teste (zoom do Windows
   em 125% ou 150%), use a calibração no fim da tela.
2. Escolha o teste. Um pop-up mostra como são as bolas; depois, clique na tela para começar. Esc solta o mouse.
   - **Teste preciso (recomendado, cerca de 3 min)**: 7 duplas de rodadas, cada rodada com 14 bolas vermelhas. As
     duas rodadas de uma dupla usam as mesmas bolas, uma com a sensi menor e outra com a maior. Depois de cada dupla,
     a próxima vai para perto do seu melhor provável. Se você soltar o mouse no meio, as duplas terminadas ficam
     guardadas e dá para continuar de onde parou. Se a sugestão já estiver decidida antes do fim, um pop-up oferece
     terminar ali; o padrão é continuar, porque as rodadas que faltam deixam a faixa mais estreita.
   - **Teste rápido (cerca de 20 s)**: uma rodada de 20 bolas (13 grandes e 7 menores) e uma primeira estimativa.
     O resultado convida para o teste preciso.
3. **Resultado**: a sensi para colocar no jogo, com o comando `sensitivity X` pronto para copiar, e o tempo de
   reação, medido nas próprias bolas. No teste preciso, o resultado também tem:
   - a **faixa de sensi** (as sensis em que você rende quase igual ao seu melhor);
   - **"Por que este número?"** em três passos (o que foi jogado, o que foi medido e a conclusão);
   - **"Ver detalhes do teste"**, com uma frase por dupla de rodadas.
4. **Seus testes**: o histórico fica no navegador (localStorage) e pode ser apagado, com confirmação.
5. **Envie o feedback do seu teste**: baixa um arquivo com os movimentos da mira em cada rodada e a sensi sugerida,
   sem nome nem e-mail. O site não envia nada sozinho; a pessoa manda o arquivo se quiser.

Atalhos no resultado: **Espaço** faz a ação principal e **R** repete com a mesma sensi.

### Aba Testar sensi

Para treinar com uma sensi escolhida: 30 bolas (cerca de 30 s) e o resultado em precisão e tempo de reação,
comparado com o teste anterior. Quem ainda não fez o teste de sensibilidade recebe um aviso para fazê-lo primeiro.
Os testes desta aba têm histórico próprio.

O DPI nunca muda nos testes: só a sensibilidade. O teste roda num quadro 2D leve (sem 3D e sem bibliotecas: só
HTML/CSS e Web Audio). Cada rodada usa um de 5 roteiros de bolas (Horizontal, Diagonais, Longe, Perto, Misto), sem
repetir o mesmo em seguida, e um som curto marca cada acerto (botão de som no topo).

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

Detalhes e números em [`docs/decisoes.md`](docs/decisoes.md); estudos em [`docs/pesquisa.md`](docs/pesquisa.md).

**Pontuação de cada bola.** Velocidade (throughput de Fitts, sem o tempo de reação) com desconto pelos cliques fora.
As 2 primeiras bolas de cada rodada ficam de fora, porque a mão ainda está se acostumando com a sensi (NVIDIA;
Warburton et al. 2023).

**Curva pessoal** (decisões 66 e 68). Junta as bolas dos seus últimos 12 testes e ajusta o desempenho em função do
cm/360, como no estudo da NVIDIA (Boudaoud et al.), mas para uma pessoa só. A forma parte do que os estudos mostram
(desempenho que cai dos dois lados de um pico, com o pico típico perto de 40 cm/360), e os seus dados dizem onde fica
o seu pico. A **faixa de sensi** é o trecho em volta do pico com pelo menos 97% do melhor desempenho, com no máximo
±15% de sensi, e a sensi sugerida sempre fica dentro dela (decisão 72).

**Teste preciso** (decisões 69 a 71). A 1ª dupla joga a sensi ÷ 2,4 e × 2,4 em volta do seu melhor provável (dos
testes anteriores, ou da sensi atual). Depois de cada dupla a curva é refeita, e a próxima dupla joga em volta do pico
dela, mais aberta quando o pico ainda é incerto. No fim, a sugestão anda da sensi atual na direção do pico, num passo
do tamanho da certeza de que a sensi atual está fora da faixa boa; mudanças menores que 3% viram "mantenha". Como mede
o desempenho direto, funciona também para quem tem o ótimo fora do comum.

**Teste rápido.** Uma rodada só não mostra o pico, então a estimativa usa o que os estudos têm em comum:

- entre 20 e 80 cm/360 o desempenho quase não muda (NVIDIA, Casiez, Lin, Jellinek & Card): a distância até
  40 cm/360 pesa na estimativa, e a sugestão nunca sai dessa faixa;
- sensi alta passa da borda das bolas (overshoot), mais nas difíceis (Casiez, NVIDIA, Bohan, Pang);
- com a mão perto do limite do braço (~1,5 m/s, Casiez), a sugestão nunca é reduzir;
- parar antes da bola e corrigir é estratégia, não sinal de sensi (Elliott et al. 2004), e fica de fora.

O passo vai até dobrar ou cortar pela metade a sensi; abaixo de ~15%, a sugestão é manter. A curva pessoal só muda a
sugestão do teste rápido com 95% de certeza, e nunca quando os dados não mostram relação entre sensi e desempenho
(decisão 74).

Os pesos foram ajustados com jogadores simulados, numa bateria de testes fora deste repositório, e conferidos com
gravações de pessoas reais (decisão 63). A sensi dos pros de CS2 (metade central entre **43–59 cm/360**, CSDB, 818
pros) e a do Valorant (**47–73 cm/360**, ProSettings.net via SteamDB, 100 pros) aparecem só como comparação.

## Estrutura

```
src/core/        conversões puras (sensibilidade, FOV), números e os perfis do CS2 e do Valorant
src/aim/         teste de mira: input (pointer lock), quadro 2D, som, roteiros de bolas, rodada
src/analysis/    métricas por bola, curva pessoal, sugestão do teste rápido e do preciso
src/reaction/    tempo de reação medido nas bolas
src/storage/     histórico e preferências (localStorage) e os dados brutos do feedback
src/ui/          telas (configuração, resultado, Testar sensi), pop-ups, gráfico
src/paginas/     script das páginas de privacidade e termos (privacidade.html e termos.html, na raiz)
src/dev/         ferramentas só de desenvolvimento (ficam fora do build)
public/          ícones, imagem de compartilhamento (og.png), robots.txt e sitemap.xml
vercel.json      cabeçalhos de segurança (CSP) e cache dos arquivos com hash
tests/           testes Vitest
docs/            pesquisa (com fontes) e registro de decisões
```

O código separa o perfil do jogo (`src/core/games/`: yaw, FOV, limites de sensi, onde ajustar no jogo) do resto. Cada
jogo tem a sua sensi salva, o seu histórico e a sua curva, e as cores da interface mudam com o jogo (decisão 77).
SensiLab é um projeto independente, não afiliado à Valve nem à Riot Games.

### Ferramentas de desenvolvimento (só com `npm run dev`)

- `?robo=humano` ou `?robo=rapido`: um robô joga as rodadas sozinho, em ritmo de pessoa ou sem esperas.
- Endereços que abrem uma tela direto, sem jogar: `#demo`, `#resultado-preciso-pico`, `#resultado-preciso-manter`,
  `#resultado-preciso-passo`, `#ultimo-preciso`, `#testar-demo`, `#popup`, `#cena`.

## Limitações conhecidas

- O navegador **não reproduz 100% o jogo**: input lag, frame pacing, modelos de jogadores, recoil e movimentação são
  diferentes. Use a sugestão como ponto de partida e confirme jogando.
- Sem `unadjustedMovement` (Firefox < 152, Safari < 18.4, Chrome no Linux), a aceleração do sistema pode distorcer o
  teste.
- Há relatos de que o Chrome escala `movementX` pelo `devicePixelRatio`. Isso não está confirmado para todas as
  versões; a calibração opcional corrige.
- O teste rápido tem poucas bolas: é uma primeira estimativa. O teste preciso é o recomendado.
- Os pesos foram validados em jogadores simulados e em poucas pessoas reais. Ainda faltam dados de mais pessoas.
- O teste não tem escopo: `zoom_sensitivity_ratio` é só registrado.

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
