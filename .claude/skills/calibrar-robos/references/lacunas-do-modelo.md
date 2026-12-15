# Lacunas do modelo dos robôs

O que os humanos fazem e o modelo de `src/sim/jogador.ts` não consegue imitar, nem com os parâmetros ajustados.
Atualize a cada pessoa analisada: quem mostrou, o valor, a causa provável e o artigo. Quando uma lacuna aparecer em
várias pessoas, ela vira a próxima mudança do modelo.

## Encontradas até agora

| # | Lacuna | Pessoas | Humano × melhor robô | Causa provável |
|---|---|---|---|---|
| 1 | 1º movimento longo e lento | autor (22 rodadas) | 173 × 125 ms; mão 27 × 37 cm/s; com 16 rodadas: 177 × 138 ms, 26 × 32 cm/s | o robô escolhe a duração "ótima" (Meyer 1988) e acelera até o limite; o humano é mais cauteloso |
| 2 | Frenagem longa (pico de velocidade cedo) | autor | pico a 37% do movimento (34% no teste de 16:17) × 44–47% | o mínimo-jerk é simétrico; em mira precisa a desaceleração se alonga |
| 3 | Reação mais rápida | autor | 191 × 262 ms (o ajuste de 16 rodadas piorou: sobra 2,1) | a reação medida inclui o início do movimento; o humano antecipa (alvos seguidos, ritmo previsível) |
| 4 | Alvo perto demora mais que alvo longe | autor | perto 718 × longe 662 ms (robô: 617 × 666) | o gargalo humano é a precisão fina, não a distância; Fitts humano 25 ms/bit × robô 44–95 |
| 5 | Precisão fina acompanha o tamanho do alvo na tela | autor | espalhamento perto 0,8 → 1,9 mm de mão de 32 para 55 cm/360; robô ~constante | o robô tem piso de precisão fixo na mão (`sigma0Cm`); o humano parece mirar pelo tamanho visual do alvo |
| 6 | Clique errado colado na borda do alvo | autor (testes de 16:17 e 16:35, 11 cliques com posição) | 1,08 raio do centro × 1,45 no robô ajustado (sobra 2,6); para chegar perto, o ajuste sobe a `pressa` e o robô erra 0,44 clique por alvo contra 0,20 (sobra 2,0). Repetiu nos dois testes: é a próxima mudança do modelo | o robô com pressa clica a até 2,5 raios (`PERTO_RAIOS`); o humano erra por pouco, clicando quando a mira ainda está chegando à borda |

No teste de 16:17 (o feedback novo, que veio com outro `jogadorId` porque o preview local tem dados próprios):
0,89 correções por alvo (robôs 0,11–0,53) e 1º movimento parando em 0,86 da distância (robôs 0,91–1,01).

**Mão no limite × mão por escolha** (teste preciso de 16:35, 22 rodadas): com cm/360 acima de 45 a mão do autor
chega a 37 cm/s, mas o robô ajustado fica preso em ~30 cm/s em qualquer sensi, porque o ajuste baixou `vMaxCmS` (32)
para imitar os movimentos lentos das outras sensis. Ou seja, o humano vai devagar por escolha (lacuna 1), não por
limite da mão. Isso pesa no cálculo: o robô "acha" que sensi baixa esbarra na mão antes do que o humano, e o platô
dele termina em 49 cm, contra 54 na curva real.

Com as 16 rodadas, o robô do autor passou a ter a mesma faixa de sensi que o app mediu nele: ótimo 39 cm e platô
27–55 cm (curva real: pico 39,6, platô 28–55). Com 15 rodadas eram 44 cm e 44–49 cm. Com 22: ótimo 39 cm,
platô 35–49 (curva real com o preciso de 16:35: pico 39,4, platô 29–54).

## Mudanças candidatas no modelo (ainda não feitas)

- **Perfil de velocidade assimétrico** (lacunas 1 e 2): fase de desaceleração mais longa quanto menor o alvo
  (MacKenzie, Marteniuk et al. 1987, "Three-dimensional movement trajectories in Fitts' task"). Ex.: parâmetro
  `frenagem` que desloca o pico do mínimo-jerk para antes do meio.
- **Cautela na duração** (lacuna 1): o humano não minimiza só o tempo; um fator que alonga a duração escolhida.
- **Precisão em parte visual** (lacunas 4 e 5): parte do erro do ponto final proporcional ao tamanho angular do alvo,
  não só ao espaço da mão. Cuidado: isso mexe direto no que torna uma sensi melhor que outra; validar com várias
  pessoas antes, porque derruba a premissa do sinal "resolução da mão" (plano de dez/2026).
- **Pressa no clique só bem perto da borda** (lacuna 6): `PERTO_RAIOS` de 2,5 para ~1,2–1,5, ou a chance de
  clicar crescendo à medida que a mira chega perto. Ajustar quando houver mais arquivos com `errosClique`.
- **Reação**: ajustar a medida (só início de movimento em direção ao alvo) antes de mexer no modelo.

## Dados que ainda faltam

- `errosClique` só existe nos arquivos de feedback novos (e, desde 15/12, também nos robôs): o traço "clique errado:
  distância ao centro" ajusta o parâmetro `pressa` (clicar sem parar a mira).
- Mais pessoas: por enquanto só o autor. O jeito de mirar (pulso/braço, mousepad) não é perguntado; se importar,
  tem de aparecer nos traços medidos (ex.: velocidade máxima da mão e distância percorrida).
