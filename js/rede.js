// REDE: conexão com o servidor de salas e canal até o parceiro

// Aberto em localhost (teste local), usa o servidor local; no GitHub Pages, usa o servidor do Render
const ENDERECO_DO_SERVIDOR = ["localhost", "127.0.0.1", ""].includes(window.location.hostname)
    ? "ws://localhost:8000/ws"
    : "wss://tcp-simulator.onrender.com/ws";

// No plano gratuito, o Render desliga o servidor sem uso e leva até ~1 minuto para religar
const AVISAR_SERVIDOR_ACORDANDO_APOS = 3000;
const ESPERA_POR_TENTATIVA = 2000;
const ESPERA_MAXIMA_ENTRE_TENTATIVAS = 10000;

let conexaoComServidor = null;
let tentativasDeReconexao = 0;

function conectarServidor() {
    conexaoComServidor = new WebSocket(ENDERECO_DO_SERVIDOR);
    const avisoDeServidorAcordando = setTimeout(avisarServidorAcordando, AVISAR_SERVIDOR_ACORDANDO_APOS);

    conexaoComServidor.onopen = () => {
        clearTimeout(avisoDeServidorAcordando);
        tentativasDeReconexao = 0;
        mostrarStatusLobby("Conectado. Crie uma sala ou escolha uma da lista.", "ok");
    };
    conexaoComServidor.onmessage = (evento) => {
        try { rotearMensagemDoServidor(JSON.parse(evento.data)); }
        catch (erro) { console.error("Mensagem inválida do servidor:", erro); }
    };
    // onerror é sempre seguido de onclose; a reconexão fica só aqui
    conexaoComServidor.onclose = () => {
        clearTimeout(avisoDeServidorAcordando);
        aoPerderServidor();
        agendarReconexao();
    };
}

function avisarServidorAcordando() {
    if (conexaoComServidor.readyState !== WebSocket.CONNECTING) return;
    mostrarStatusLobby("Acordando o servidor... no plano gratuito isso pode levar até 1 minuto. Enquanto isso, dá para praticar sozinho.", "aviso");
}

function agendarReconexao() {
    tentativasDeReconexao++;
    const espera = Math.min(ESPERA_POR_TENTATIVA * tentativasDeReconexao, ESPERA_MAXIMA_ENTRE_TENTATIVAS);
    mostrarStatusLobby(`Sem conexão com o servidor. Tentando de novo em ${espera / 1000} s...`, "erro");
    setTimeout(conectarServidor, espera);
}

function servidorConectado() {
    return conexaoComServidor !== null && conexaoComServidor.readyState === WebSocket.OPEN;
}

function enviarAoServidor(mensagem) {
    if (servidorConectado()) conexaoComServidor.send(JSON.stringify(mensagem));
}

// Mensagens que o próprio servidor gera (lobby e entrada/saída do parceiro);
// o resto foi enviado pelo parceiro e o servidor só repassou
function rotearMensagemDoServidor(mensagem) {
    switch (mensagem.type) {
        case "ROOM_LIST": renderizarListaDeSalas(mensagem.rooms); break;
        case "ROOM_ACCEPTED": aoEntrarNaSala(mensagem.room_id, mensagem.role); break;
        case "ERROR": mostrarStatusLobby(mensagem.message, "erro"); break;
        case "PEER_JOINED": aoParceiroEntrar(); break;
        case "PEER_LEFT": aoParceiroSair(); break;
        default: tratarMensagemDoParceiro(mensagem);
    }
}

function tratarMensagemDoParceiro(mensagem) {
    switch (mensagem.type) {
        case "PORT_INFO": definirPortaDoParceiro(mensagem.port); break;
        case "STATE_INFO": mostrarEstadoDoParceiro(mensagem.estado); break;
        case "CHAOS_SYNC": definirLaboratorioAtivo(mensagem.action === "OPEN", false); break;
        case "CHAOS_SPAWN": receberPacoteDoParceiro(mensagem.payload); break;
        case "CHAOS_PAUSE": aplicarPausa(mensagem.is_paused, mensagem.paused_by); break;
        case "CHAOS_EDIT": aplicarEdicaoRemota(mensagem.payload); break;
        case "CHAOS_BUFFER_SYNC": renderizarBuffer("direita", mensagem.payload.seqs); break;
        case "CHAOS_LOG": registrarNoLaboratorio(`Parceiro: ${mensagem.texto}`, mensagem.tipo); break;
        case "CHAOS_FLASH": piscarNo("direita", mensagem.corrompido); break;
        default: if (ehSegmentoTcp(mensagem) && !lab.ativo) receberSegmentoTcp(mensagem);
    }
}

// CANAL ATÉ O PARCEIRO
// Em dupla, as mensagens passam pelo servidor; no modo solo, vão para o parceiro virtual.
const canal = {
    parceiroVirtual: null,

    get modoSolo() { return this.parceiroVirtual !== null; },

    enviar(mensagem) {
        if (!this.modoSolo) { enviarAoServidor(mensagem); return; }
        // Entrega assíncrona, como numa rede: a resposta nunca chega no meio da ação que a provocou
        setTimeout(() => this.parceiroVirtual.receber(mensagem), 0);
    },

    // Em dupla, o próprio parceiro detecta a chegada na tela dele; no modo solo, alguém precisa avisá-lo
    notificarChegadaAoParceiro(pacote) {
        if (this.modoSolo) this.parceiroVirtual.receberNoLaboratorio(pacote);
    }
};
