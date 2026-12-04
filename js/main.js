// INICIALIZAÇÃO: liga os botões da página às funções e conecta ao servidor

function ligar(id, evento, acao) {
    document.getElementById(id).addEventListener(evento, acao);
}

function ligarCabecalho() {
    ligar("botao-tema", "click", alternarTema);
    ligar("botao-guia", "click", () => document.getElementById("guia").showModal());
    ligar("btn-fechar-guia", "click", () => document.getElementById("guia").close());
    // Clicar fora da caixa do guia (no fundo escurecido) também fecha
    ligar("guia", "click", (evento) => { if (evento.target.id === "guia") evento.target.close(); });
}

function ligarLobby() {
    ligar("btn-criar-sala", "click", criarSala);
    ligar("btn-entrar-sala", "click", entrarEmSala);
    ligar("btn-modo-solo", "click", entrarNoModoSolo);
    ligar("room-pass", "keydown", (evento) => { if (evento.key === "Enter") entrarEmSala(); });
}

function ligarSimulador() {
    ligar("btn-handshake", "click", iniciarHandshake);
    ligar("btn-fin", "click", iniciarEncerramento);
    ligar("btn-send-data", "click", enviarMensagem);
    ligar("msg-input", "keydown", (evento) => { if (evento.key === "Enter") enviarMensagem(); });
    ligar("btn-sair-sala", "click", voltarAoLobby);
    ligar("btn-open-chaos", "click", alternarLaboratorio);
    ligar("btn-limpar-diagrama", "click", limparDiagrama);
    ligar("btn-aguardar-parceiro", "click", aguardarNovoParceiro);
    ligar("btn-voltar-lobby", "click", voltarAoLobby);
}

function ligarLaboratorio() {
    ligar("btn-fechar-laboratorio", "click", alternarLaboratorio);
    ligar("btn-fire-burst", "click", dispararRajada);
    ligar("btn-pause-toggle", "click", solicitarPausa);
    ligar("active-packet-list", "click", aoClicarNaListaDeEdicao);
    document.querySelectorAll(".btn-opt").forEach(botao => {
        botao.addEventListener("click", () => escolherTamanhoDaRajada(Number(botao.dataset.quantidade), botao));
    });
}

aplicarTema(temaAtual());
iniciarDiagrama();
ligarCabecalho();
ligarLobby();
ligarSimulador();
ligarLaboratorio();
conectarServidor();
