---
name: calibrar-robos
description: >-
  Analisa os arquivos de teste de pessoas reais do SensiLab (sensilab-feedback-*.json, do botão "Envie o feedback do
  seu teste", ou sensilab-rodadas-*.json da gravação de desenvolvimento) e calibra com eles os robôs do simulador
  (src/sim), para que o cálculo da sugestão de sensi seja testado em robôs que miram como humanos. Use sempre que o
  usuário mandar ou mencionar um arquivo de feedback/dados brutos de teste, pedir para "analisar o teste de alguém",
  "comparar humano com robô", "ajustar/calibrar/melhorar os robôs", conferir a lógica ou o cálculo com dados reais, ou
  quando for mexer no cálculo da sugestão (src/analysis) e houver dados humanos para conferir, mesmo que não diga
  "skill" nem "robô".
---

# Calibrar os robôs com testes de pessoas reais

## Por que isto existe

O cálculo da sugestão (src/analysis/suggest.ts, curva.ts) foi ajustado e validado em **robôs** (src/sim/jogador.ts):
jogadores simulados com um modelo motor tirado de artigos (mínimo-jerk, ruído proporcional à velocidade, submovimentos
otimizados de Meyer, limite de velocidade da mão de Casiez). Só que cada pessoa mira de um jeito, e o primeiro humano
comparado (o autor do projeto, dez/2026) ficou **fora da faixa de todos os robôs** em vários traços: reação mais rápida,
mão mais lenta, 1º movimento mais longo, frenagem longa, precisão fina pior e mais correções. Um cálculo afinado só em
robôs pode errar com gente de verdade.

O objetivo é um ciclo que melhora a cada teste recebido:

1. medir como cada pessoa mira;
2. ajustar um robô que mire como ela;
3. ver o que nem o melhor robô reproduz (isso é lacuna do **modelo**, não da pessoa) e corrigir o modelo;
4. rodar o cálculo da sugestão na população de robôs humanos e só então, se ele errar, mexer no cálculo, sempre
   conferindo com os artigos.

O usuário escreve em português: responda em português, sem jargão desnecessário (explique "desvio", "platô" etc.
numa frase quando aparecerem pela primeira vez).

## De onde vêm os dados

O botão **"Envie o feedback do seu teste"**, na tela de resultado (rápido e preciso), baixa
`sensilab-feedback-AAAAMMDD-HHMM.json` com:

- `rodadas[]`: cada rodada com a trajetória da mira (uma amostra por evento do mouse, até 1000 Hz), os alvos (posição,
  raio, tipo flick/micro, quando apareceu e foi acertado), `errosClique` (onde a mira estava em cada clique fora do
  alvo), a bola amarela quadro a quadro e a `config` (DPI, sensi, resolução, formato, calibração, projeção);
- `resultado`: o que o app sugeriu (sensi atual e sugerida; no preciso, desfecho e comparações);
- `app`: commit do deploy e versões dos cálculos (para saber qual lógica gerou a sugestão);
- `jogadorId`: código aleatório do navegador, que junta os testes da mesma pessoa sem nome nem e-mail.

O testador não responde nada: tudo vem do próprio teste. O usuário decidiu assim (sem perguntas no feedback), então
não acrescente formulário nem perguntas; o que a análise precisar tem de ser medido no teste.

Arquivos antigos `sensilab-rodadas-*.json` (gravação de desenvolvimento) têm o mesmo `rodadas[]`, mas sem
`jogadorId`, `app` nem `errosClique`: pergunte de quem são e use `--sem-id <nome>`.

Se o feedback não tiver algo de que a análise precisa, o lugar de acrescentar é a coleta automática
(`src/storage/brutos.ts`, `src/aim/session.ts`). Mantenha o arquivo sem dados pessoais e sem envio automático: o
testador baixa e manda por conta própria.

## Passo a passo

### 1. Guardar os arquivos

Copie cada arquivo para `dados/humanos/<pessoa>/` (crie a pasta). **A pasta é a pessoa**: os scripts juntam tudo o que
está numa pasta, seja qual for o `jogadorId`. Pessoa nova: use o `jogadorId` como nome da pasta. A mesma pessoa
pode chegar com outro `jogadorId` (outro navegador, ou o site em outro endereço, como o preview local em
localhost:4173, que tem dados próprios): se o arquivo parecer de alguém que já tem pasta (mesma configuração, mesmo
jeito de mirar), pergunte ao usuário antes de juntar. `dados/` está no .gitignore: são testes de pessoas e ficam só
nesta máquina. Não apague os originais em Downloads. Os testes do autor ficam em `dados/humanos/autor/`.

### 2. Comparar a pessoa com os robôs

```bash
npx vite-node .claude/skills/calibrar-robos/scripts/comparar.ts dados/humanos/<id>
```

(Leva poucos segundos. Para arquivos fora de `dados/humanos` e sem `jogadorId`: `--sem-id <id>` antes deles.)

Mostra, para cada traço, o humano, o robô base, a faixa p10–p90 dos robôs padrão e o robô já ajustado à pessoa (se
existir). `⚠` = a pessoa está fora de 90% dos robôs. A segunda tabela mostra como os traços **mudam com o cm/360**:
é isso que o cálculo da sugestão usa, então uma tendência diferente da dos robôs pesa mais do que um valor isolado.

Só rodadas com raw input entram. Rodadas repetidas (mesmo `quando`) contam uma vez.

### 3. Ajustar o robô da pessoa

```bash
npx vite-node .claude/skills/calibrar-robos/scripts/ajustar.ts dados/humanos/<id>
```

Procura (Nelder-Mead, ~40 s por pessoa) os parâmetros de `PerfilJogador` que, jogando as **mesmas rodadas** da pessoa
(mesma sensi, DPI, roteiro de alvos e quadro), reproduzem os traços dela. Grava em `src/sim/perfis-humanos.json`
(substitui a entrada da mesma pessoa) com `residuos`: quanto sobrou de cada traço, em desvios da população de robôs.
Precisa de pelo menos 4 rodadas; o ideal é ter rodadas em sensis bem diferentes (o teste preciso dá isso).

Leia os resíduos assim:
- |sobra| ≤ 1: o modelo consegue imitar esse traço da pessoa;
- |sobra| > 1 (`⚠`): nem o melhor robô imita: **lacuna do modelo**. Registre em
  `references/lacunas-do-modelo.md` (com a pessoa, o valor e a provável causa);
- uma lacuna que aparece em **várias pessoas** é a próxima mudança do modelo (passo 5).

### 4. Rodar o cálculo nos robôs humanos

```bash
npx vitest run -c vitest.sim.config.ts sim/humanos.sim.ts
```

Mostra o ótimo e o platô (faixa de cm/360 com ≥ 97% do melhor desempenho) do robô de cada pessoa, e a perda média
/ % no platô do teste rápido e do preciso numa população feita das pessoas reais (`populacaoHumana`). Confira o ótimo
do robô com a faixa de sensi que o app mostrou para a pessoa real (está no `resultado` ou no histórico dela): se
discordarem muito, o robô ainda não representa a pessoa, e qualquer conclusão sobre o cálculo fica fraca.

Compare com `sim/validacao.sim.ts` (populações estreita, larga e deslocada) para ver se o cálculo vai pior nos
humanos do que nos robôs antigos.

### 5. Melhorar o modelo (quando uma lacuna se repete)

Mexa em `src/sim/jogador.ts` só com base em artigo e só para algo que os dados mostraram. Depois:
1. rode `ajustar.ts` de novo para **todas** as pessoas (`dados/humanos`), porque os perfis antigos foram ajustados ao
   modelo antigo;
2. confira que os resíduos caíram e que nenhum outro traço piorou;
3. rode `sim/humanos.sim.ts`, `sim/validacao.sim.ts` e `sim/consenso.sim.ts`.

Veja `references/lacunas-do-modelo.md` para as lacunas já encontradas e as mudanças candidatas, com os artigos.

### 6. Só então mexer no cálculo da sugestão

Se o cálculo errar na população humana (perda maior ou menos tempo no platô que nas populações antigas), proponha a
mudança ao usuário antes de fazer: o que muda, qual artigo apoia, e o efeito medido nas populações humana **e**
antigas (não pode piorar as outras). Mudanças no cálculo precisam de teste em `tests/` e entrada em `docs/decisoes.md`.

## O que entregar ao usuário

Um relatório curto, em português:

1. **Quem e quanto**: pessoa (id), rodadas, sensis.
2. **Como ela mira comparada aos robôs**: só os traços com `⚠`, em linguagem simples (ex.: "a mão é mais lenta que a
   de todos os robôs: 27 cm/s contra 34–56").
3. **O robô dela**: os parâmetros que mudaram em relação ao base e o que ficou sem imitar (lacunas).
4. **O cálculo nela**: o ótimo do robô × a faixa que o app mostrou; perda e % no platô na população humana.
5. **Próximo passo**: uma recomendação (mais testes de quem, mudar o modelo em quê, ou mexer no cálculo em quê).

Deixe claro o tamanho da amostra: uma pessoa mostra onde o modelo erra, mas não quanto as pessoas variam entre si.
Para mudar o cálculo, queira dados de várias pessoas (umas 8 ou mais).

## Cuidados

- `perfis-humanos.json` e `sim/humanos.sim.ts` entram no git (são números, sem dados pessoais); `dados/` não.
- Os scripts rodam com `npx vite-node` (os testes de simulação, com o vitest de simulação). Eles importam o código
  do app (`src/`), então medem exatamente o que o app mede.
- A outra sessão do projeto cuida do visual: se precisar de tela nova para a coleta, use só os tokens de cor do
  `style.css` e acrescente CSS em bloco novo no fim do arquivo.
- Commits só quando o usuário pedir.
