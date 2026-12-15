# Lacunas do modelo dos robôs

O que os humanos fazem e o modelo de `src/sim/jogador.ts` não consegue imitar, nem com os parâmetros ajustados.
Atualize a cada pessoa analisada: quem mostrou, o valor, a causa provável e o artigo. Quando uma lacuna aparecer em
várias pessoas, ela vira a próxima mudança do modelo.

## Encontradas até agora

| # | Lacuna | Pessoas | Humano × melhor robô | Causa provável |
|---|---|---|---|---|
| 1 | 1º movimento longo e lento | autor (15 rodadas) | 173 × 125 ms; mão 27 × 37 cm/s | o robô escolhe a duração "ótima" (Meyer 1988) e acelera até o limite; o humano é mais cauteloso |
| 2 | Frenagem longa (pico de velocidade cedo) | autor | pico a 38% do movimento × 46% | o mínimo-jerk é simétrico; em mira precisa a desaceleração se alonga |
| 3 | Reação mais rápida | autor | 191 × 239 ms | a reação medida inclui o início do movimento; o humano antecipa (alvos seguidos, ritmo previsível) |
| 4 | Alvo perto demora mais que alvo longe | autor | perto 718 × longe 662 ms (robô: 617 × 666) | o gargalo humano é a precisão fina, não a distância; Fitts humano 25 ms/bit × robô 44–95 |
| 5 | Precisão fina acompanha o tamanho do alvo na tela | autor | espalhamento perto 0,8 → 1,9 mm de mão de 32 para 55 cm/360; robô ~constante | o robô tem piso de precisão fixo na mão (`sigma0Cm`); o humano parece mirar pelo tamanho visual do alvo |

## Mudanças candidatas no modelo (ainda não feitas)

- **Perfil de velocidade assimétrico** (lacunas 1 e 2): fase de desaceleração mais longa quanto menor o alvo
  (MacKenzie, Marteniuk et al. 1987, "Three-dimensional movement trajectories in Fitts' task"). Ex.: parâmetro
  `frenagem` que desloca o pico do mínimo-jerk para antes do meio.
- **Cautela na duração** (lacuna 1): o humano não minimiza só o tempo; um fator que alonga a duração escolhida.
- **Precisão em parte visual** (lacunas 4 e 5): parte do erro do ponto final proporcional ao tamanho angular do alvo,
  não só ao espaço da mão. Cuidado: isso mexe direto no que torna uma sensi melhor que outra; validar com várias
  pessoas antes, porque derruba a premissa do sinal "resolução da mão" (plano de dez/2026).
- **Reação**: ajustar a medida (só início de movimento em direção ao alvo) antes de mexer no modelo.

## Dados que ainda faltam

- `errosClique` só existe nos arquivos de feedback novos: o traço "clique errado: distância ao centro" ajusta o
  parâmetro `pressa` (clicar sem parar a mira) quando houver arquivos com ele.
- Mais pessoas: por enquanto só o autor. O jeito de mirar (pulso/braço, mousepad) não é perguntado; se importar,
  tem de aparecer nos traços medidos (ex.: velocidade máxima da mão e distância percorrida).
