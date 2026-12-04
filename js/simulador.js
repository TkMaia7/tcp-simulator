// SIMULADOR PADRÃO: lobby, sala e a tela principal (cabo, inspetor, chat e histórico)

// Tempo que um segmento leva para atravessar o cabo na animação (igual à animação CSS moveRight/moveLeft)
const DURACAO_TRAVESSIA = 1500;
const LIMITE_LINHAS_HISTORICO = 200;
const SEGMENTO_VAZIO = { type: "-", tcp_seq: 0, tcp_ack: 0, payload: "" };

const meuId = gerarId("aluno");
let salaAtual = null;

const tela = {
    lobby: document.getElementById("lobby-screen"),
    simulador: document.getElementById("workspace-screen"),
    nomeDaSala: document.getElementById("room-name"),
    senhaDaSala: document.getElementById("room-pass"),
    statusLobby: document.getElementById("lobby-msg"),
    listaDeSalas: document.getElementById("lista-salas-container"),

    camadaDePacotes: document.getElementById("packet-layer"),
    historico: document.getElementById("mini-log"),
    campoMensagem: document.getElementById("msg-input"),
    botaoEnviar: document.getElementById("btn-send-data"),
    botaoConectar: document.getElementById("btn-handshake"),
    botaoDesconectar: document.getElementById("btn-fin"),
    botaoLaboratorio: document.getElementById("btn-open-chaos"),
    chat: document.getElementById("chat-window"),
    avisoCanalFechado: document.getElementById("msg-aguardando"),
    meuEstado: document.getElementById("status-client"),
    estadoDoParceiro: document.getElementById("status-server"),
    cabo: document.getElementById("wire-line"),
    minhaPorta: document.getElementById("display-my-port"),
    portaDoParceiro: document.getElementById("display-peer-port"),
    statusDaSala: document.getElementById("display-status"),

    inspetor: {
        portaOrigem: document.getElementById("insp-sport"),
        portaDestino: document.getElementById("insp-dport"),
        seq: document.getElementById("insp-seq"),
        ack: document.getElementById("insp-ack"),
        tamanho: document.getElementById("insp-len"),
        flags: document.getElementById("insp-flags"),
        payload: document.getElementById("insp-payload")
    }
};

const tcpLocal = new ExtremidadeTcp({
    porta: sortearPortaDinamica(),
    aoEnviar: aoEnviarSegmento,
    aoMudarEstado: aoMudarMeuEstado,
    aoReceberDados: (texto) => adicionarNoChat(texto, "received"),
    aoReiniciar: () => atualizarInspetor(SEGMENTO_VAZIO),
    registrar: registrarEvento
});

// LOBBY

function renderizarListaDeSalas(salas) {
    tela.listaDeSalas.innerHTML = "";
    if (salas.length === 0) {
        tela.listaDeSalas.innerHTML = '<div class="empty-msg">Nenhuma sala criada.</div>';
        return;
    }
    salas.forEach(nome => tela.listaDeSalas.appendChild(criarItemDeSala(nome)));
}

// textContent em vez de innerHTML: um nome de sala com <script> não é executado
function criarItemDeSala(nome) {
    const item = document.createElement("div");
    item.className = "room-item";
    const rotulo = document.createElement("span");
    rotulo.className = "room-item-name";
    rotulo.textContent = nome;
    const acao = document.createElement("span");
    acao.className = "room-item-action";
    acao.textContent = "Selecionar";
    item.append(rotulo, acao);
    item.addEventListener("click", () => {
        tela.nomeDaSala.value = nome;
        tela.senhaDaSala.focus();
        mostrarStatusLobby(`Sala "${nome}" selecionada.`, "info");
    });
    return item;
}

function criarSala() { pedirSala("CREATE_ROOM"); }
function entrarEmSala() { pedirSala("JOIN_ROOM"); }

function pedirSala(tipoDePedido) {
    const nome = tela.nomeDaSala.value.trim();
    if (!nome) { mostrarStatusLobby("Digite o nome da sala.", "erro"); return; }
    if (!servidorConectado()) { mostrarStatusLobby("Aguarde a conexão com o servidor.", "aviso"); return; }
    enviarAoServidor({ type: tipoDePedido, room_id: nome, password: tela.senhaDaSala.value });
}

const CORES_DE_STATUS = { ok: "var(--cor-verde)", info: "var(--cor-azul)", aviso: "var(--cor-amarelo)", erro: "var(--cor-vermelho-texto)" };

function mostrarStatusLobby(texto, tipo) {
    tela.statusLobby.textContent = texto;
    tela.statusLobby.style.color = CORES_DE_STATUS[tipo];
}

// SALA

function mostrarSimulador(nomeDaSala) {
    salaAtual = nomeDaSala;
    tela.lobby.style.display = "none";
    tela.simulador.style.display = "block";
    document.getElementById("display-room-name").textContent = nomeDaSala;
    tela.minhaPorta.textContent = `Porta: ${tcpLocal.porta}`;
    aoMudarMeuEstado(tcpLocal.estado);
    mostrarEstadoDoParceiro(null);
}

function aoEntrarNaSala(nomeDaSala, papel) {
    mostrarSimulador(nomeDaSala);
    if (papel === "HOST") {
        registrarEvento("Sala criada. Aguardando um parceiro entrar.");
        atualizarStatusDaSala("Aguardando parceiro...", "aviso");
    } else {
        registrarEvento("Você entrou na sala.");
        atualizarStatusDaSala("Parceiro conectado", "ok");
        anunciarPresenca(); // quem criou a sala já está nela e recebe a porta e o estado deste lado
    }
}

function aoParceiroEntrar() {
    registrarEvento("Parceiro entrou na sala.");
    atualizarStatusDaSala("Parceiro conectado", "ok");
    anunciarPresenca();
}

function aoParceiroSair() {
    definirLaboratorioAtivo(false, false);
    definirPortaDoParceiro(null);
    mostrarEstadoDoParceiro(null);
    atualizarStatusDaSala("Parceiro saiu", "erro");
    mostrarAviso({
        titulo: "Parceiro desconectado",
        texto: "O outro participante saiu da sala.",
        permitirAguardar: true
    });
}

function aoPerderServidor() {
    if (!salaAtual || canal.modoSolo) return;
    atualizarStatusDaSala("Sem servidor", "erro");
    mostrarAviso({
        titulo: "Conexão com o servidor perdida",
        texto: "A sala foi encerrada. Volte ao lobby para entrar em outra sala.",
        permitirAguardar: false
    });
}

function aguardarNovoParceiro() {
    esconderAviso();
    tcpLocal.reiniciar();
    atualizarStatusDaSala("Aguardando parceiro...", "aviso");
}

function voltarAoLobby() { location.reload(); }

// Cada lado informa porta e estado ao entrar, como um cliente que já conhece a porta do serviço antes do SYN
function anunciarPresenca() {
    canal.enviar({ type: "PORT_INFO", port: tcpLocal.porta });
    canal.enviar({ type: "STATE_INFO", estado: tcpLocal.estado });
}

function definirPortaDoParceiro(porta) {
    tcpLocal.portaParceiro = porta;
    tela.portaDoParceiro.textContent = porta ? `Porta: ${porta}` : "Porta: ...";
    if (porta) registrarEvento(`Porta do parceiro: ${porta}`);
}

function atualizarStatusDaSala(texto, tipo) {
    tela.statusDaSala.textContent = texto;
    tela.statusDaSala.style.color = CORES_DE_STATUS[tipo];
}

// AVISO (janela modal)

function mostrarAviso({ titulo, texto, permitirAguardar }) {
    document.getElementById("aviso-titulo").textContent = titulo;
    document.getElementById("aviso-texto").textContent = texto;
    document.getElementById("btn-aguardar-parceiro").style.display = permitirAguardar ? "" : "none";
    document.getElementById("modal-overlay").style.display = "flex";
}

function esconderAviso() { document.getElementById("modal-overlay").style.display = "none"; }

// CONEXÃO TCP DO ALUNO

function iniciarHandshake() { tcpLocal.abrir(); }
function iniciarEncerramento() { tcpLocal.fechar(); }

function enviarMensagem() {
    const texto = tela.campoMensagem.value;
    if (!texto) return;
    adicionarNoChat(texto, "sent");
    tcpLocal.enviarDados(texto);
    tela.campoMensagem.value = "";
    tela.campoMensagem.focus();
}

function aoEnviarSegmento(segmento) {
    atualizarInspetor(segmento);
    registrarSegmentoNoDiagrama(segmento, "enviado");
    animarSegmento(segmento.type, "direita");
    canal.enviar(segmento);
}

// O segmento só é processado depois de atravessar o cabo na tela
function receberSegmentoTcp(segmento) {
    registrarSegmentoNoDiagrama(segmento, "recebido");
    animarSegmento(segmento.type, "esquerda");
    setTimeout(() => {
        atualizarInspetor(segmento);
        tcpLocal.receber(segmento);
    }, DURACAO_TRAVESSIA);
}

function aoMudarMeuEstado(estado) {
    exibirEstado(tela.meuEstado, estado);
    registrarEstadoNoDiagrama("voce", estado);
    habilitarControles(estado);
    tela.cabo.classList.toggle("connected", estado === "ESTABLISHED");
    if (salaAtual) canal.enviar({ type: "STATE_INFO", estado });
    if (estado === "CLOSED") definirLaboratorioAtivo(false, true);
}

function habilitarControles(estado) {
    const conectado = estado === "ESTABLISHED";
    tela.campoMensagem.disabled = !conectado;
    tela.botaoEnviar.disabled = !conectado;
    tela.botaoDesconectar.disabled = !conectado;
    tela.botaoLaboratorio.disabled = !conectado;
    tela.botaoConectar.disabled = estado !== "CLOSED";
    tela.campoMensagem.placeholder = conectado ? "Digite mensagem..." : "Conecte para digitar...";
    tela.avisoCanalFechado.style.display = conectado ? "none" : "block";
}

// ESTADOS (selos com explicação ao passar o mouse)

const DESCRICAO_DOS_ESTADOS = {
    SEM_PARCEIRO: "Ainda não há ninguém do outro lado da conexão.",
    CLOSED: "CLOSED: não há conexão. Um lado em CLOSED aceita um SYN e responde com SYN-ACK.",
    SYN_SENT: "SYN_SENT: enviou o SYN e aguarda o SYN-ACK.",
    SYN_RCVD: "SYN_RCVD: recebeu um SYN, respondeu com SYN-ACK e aguarda o ACK final.",
    ESTABLISHED: "ESTABLISHED: conexão aberta; os dois lados podem enviar dados.",
    FIN_WAIT_1: "FIN_WAIT_1: pediu o encerramento (FIN) e aguarda o ACK.",
    FIN_WAIT_2: "FIN_WAIT_2: o FIN foi confirmado; aguarda o FIN do outro lado.",
    CLOSE_WAIT: "CLOSE_WAIT: o outro lado pediu o encerramento; este lado confirmou e ainda pode enviar dados.",
    LAST_ACK: "LAST_ACK: enviou o seu FIN e aguarda o último ACK.",
    CLOSING: "CLOSING: os dois lados enviaram FIN ao mesmo tempo; aguarda o ACK do seu FIN.",
    TIME_WAIT: "TIME_WAIT: espera um tempo antes de fechar, caso o último ACK se perca (aqui, 2 s)."
};

function exibirEstado(selo, estado) {
    selo.textContent = (estado === "SEM_PARCEIRO") ? "SEM PARCEIRO" : estado;
    selo.className = `status-badge ${estado}`;
    selo.title = DESCRICAO_DOS_ESTADOS[estado] || estado;
}

// O selo do parceiro mostra o estado que ele informou, não um palpite deste lado
function mostrarEstadoDoParceiro(estado) {
    exibirEstado(tela.estadoDoParceiro, estado || "SEM_PARCEIRO");
    registrarEstadoNoDiagrama("parceiro", estado);
}

// INSPETOR, CHAT, HISTÓRICO E ANIMAÇÃO

function atualizarInspetor(segmento) {
    const i = tela.inspetor;
    destacarValores([i.seq, i.ack, i.tamanho, i.flags]);
    i.seq.textContent = segmento.tcp_seq || 0;
    i.ack.textContent = segmento.tcp_ack || 0;
    i.tamanho.textContent = tamanhoEmBytes(segmento.payload);
    i.flags.textContent = (segmento.type === "DATA") ? "PSH" : segmento.type;
    i.portaOrigem.textContent = segmento.tcp_sport || 0;
    i.portaDestino.textContent = segmento.tcp_dport || 0;
    i.payload.textContent = segmento.payload || "[Vazio]";
}

// Reinicia a animação .flash-text (simulator.css); ler offsetWidth força o navegador a recomeçá-la
function destacarValores(elementos) {
    elementos.forEach(el => {
        el.classList.remove("flash-text");
        void el.offsetWidth;
        el.classList.add("flash-text");
    });
}

let inicioDoHistorico = null;

function registrarEvento(texto, tipo = "system") {
    if (inicioDoHistorico === null) {
        inicioDoHistorico = Date.now();
        tela.historico.textContent = "";
    }
    const segundos = ((Date.now() - inicioDoHistorico) / 1000).toFixed(1);
    const linha = document.createElement("div");
    linha.className = `log-line ${tipo}`;
    linha.textContent = `[${segundos}s] ${texto}`;
    tela.historico.appendChild(linha);
    while (tela.historico.childElementCount > LIMITE_LINHAS_HISTORICO) tela.historico.firstElementChild.remove();
    tela.historico.scrollTop = tela.historico.scrollHeight;
}

function adicionarNoChat(texto, direcao) {
    const balao = document.createElement("div");
    balao.className = `chat-msg msg-${direcao}`;
    balao.textContent = texto;
    tela.chat.appendChild(balao);
    tela.chat.scrollTop = tela.chat.scrollHeight;
}

function animarSegmento(tipo, sentido) {
    const pacote = document.createElement("div");
    pacote.className = `packet ${tipo} ${sentido === "direita" ? "anim-right" : "anim-left"}`;
    pacote.textContent = tipo;
    tela.camadaDePacotes.appendChild(pacote);
    setTimeout(() => pacote.remove(), DURACAO_TRAVESSIA + 100);
}
