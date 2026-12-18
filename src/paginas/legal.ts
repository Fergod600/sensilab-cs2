/** Páginas de texto (privacidade e termos): as cores do último jogo aberto e o "Apagar meus dados deste navegador". */
import '@fontsource-variable/archivo/wdth.css';
import '../style.css';
import { jogoPorId } from '../core/games';
import { lerJogadorId } from '../storage/brutos';
import { apagarDadosLocais, lerConfig } from '../storage/history';
import { confirmarApagar } from '../ui/popup';

document.documentElement.dataset.jogo = jogoPorId(lerConfig()?.jogoId ?? '').id;

const id = lerJogadorId();
const linhaId = document.querySelector<HTMLElement>('.legal-id');
if (linhaId && id) {
  linhaId.querySelector('code')!.textContent = id;
  linhaId.hidden = false;
}

const caixa = document.querySelector<HTMLElement>('.legal-apagar');
if (caixa) {
  confirmarApagar(
    caixa,
    '.b-apagar-dados',
    'Apagar a configuração, o histórico dos testes e o código aleatório deste navegador? Não dá para desfazer.',
    () => {
      apagarDadosLocais();
      linhaId?.setAttribute('hidden', '');
      caixa.innerHTML = '<p class="hist-aviso" role="status">Pronto: os dados do SensiLab deste navegador foram apagados.</p>';
    },
  );
}
