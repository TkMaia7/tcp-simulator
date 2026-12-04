// MÁQUINA DE ESTADOS DO TCP
// Uma ExtremidadeTcp é um lado da conexão. A interface do aluno usa uma instância;
// o parceiro virtual (modo solo) usa outra, com exatamente a mesma lógica.

// Pausas antes das respostas automáticas (ms): dão tempo de o aluno acompanhar cada passo na tela
const ATRASO_RESPOSTA = 1000;
const ATRASO_ACK_DO_FIN = 500;
const ATRASO_FIN_PASSIVO = 1500;
// O TCP real espera 2×MSL (até alguns minutos); aqui são 2 s para não travar a atividade em sala
const DURACAO_TIME_WAIT = 2000;

// SYN, SYN-ACK e FIN ocupam 1 número de sequência mesmo sem carregar dados
const TIPOS_QUE_OCUPAM_UM_NUMERO = ["SYN", "SYN-ACK", "FIN"];

const TIPOS_DE_SEGMENTO_TCP = ["SYN", "SYN-ACK", "ACK", "DATA", "FIN"];

function ehSegmentoTcp(mensagem) {
    return TIPOS_DE_SEGMENTO_TCP.includes(mensagem.type);
}

// Número de sequência inicial (ISN) sorteado a cada conexão, como no TCP real
function sortearNumeroInicial() {
    return sortearInteiro(100, 1099);
}

class ExtremidadeTcp {
    /**
     * @param {object} opcoes
     * @param {number} opcoes.porta            porta de origem deste lado
     * @param {function} opcoes.aoEnviar       recebe cada segmento que este lado envia
     * @param {function} opcoes.aoMudarEstado  recebe (estadoNovo, estadoAnterior)
     * @param {function} [opcoes.aoReceberDados]  recebe o texto de um segmento DATA
     * @param {function} [opcoes.aoReiniciar]     chamado quando a conexão volta a CLOSED do zero
     * @param {function} [opcoes.registrar]       recebe (texto, tipo) para o histórico de eventos
     */
    constructor({ porta, aoEnviar, aoMudarEstado, aoReceberDados = () => {}, aoReiniciar = () => {}, registrar = () => {} }) {
        this.porta = porta;
        this.portaParceiro = null;
        this.aoEnviar = aoEnviar;
        this.aoMudarEstado = aoMudarEstado;
        this.aoReceberDados = aoReceberDados;
        this.aoReiniciar = aoReiniciar;
        this.registrar = registrar;

        this.temporizadores = new Set();
        this.estado = "CLOSED";
        this.zerarNumeracao();
    }

    // AÇÕES INICIADAS PELO USUÁRIO

    abrir() {
        if (this.estado !== "CLOSED") return;
        this.mudarEstado("SYN_SENT");
        this.enviar("SYN");
    }

    fechar() {
        if (this.estado !== "ESTABLISHED") return;
        this.mudarEstado("FIN_WAIT_1");
        this.enviar("FIN");
    }

    enviarDados(texto) {
        if (this.estado !== "ESTABLISHED" || !texto) return;
        this.enviar("DATA", texto);
    }

    reiniciar() {
        this.cancelarTemporizadores();
        this.mudarEstado("CLOSED");
        this.zerarNumeracao();
        this.aoReiniciar();
    }

    // RECEPÇÃO DE SEGMENTOS

    receber(segmento) {
        if (!this.portaParceiro && segmento.tcp_sport) this.portaParceiro = segmento.tcp_sport;
        this.registrar(this.descreverSegmento("RX", segmento), "recv");
        this.atualizarAck(segmento);

        const tratarNoEstado = {
            CLOSED: this.receberEmClosed,
            SYN_SENT: this.receberEmSynSent,
            SYN_RCVD: this.receberEmSynRcvd,
            ESTABLISHED: this.receberEmEstablished,
            FIN_WAIT_1: this.receberEmFinWait1,
            FIN_WAIT_2: this.receberEmFinWait2,
            LAST_ACK: this.receberEmLastAck,
            CLOSING: this.receberEmClosing
        }[this.estado];
        if (tratarNoEstado) tratarNoEstado.call(this, segmento.type, segmento);
    }

    // O próximo ACK deste lado é o SEQ recebido + o espaço que o segmento ocupa
    atualizarAck(segmento) {
        const seq = Number(segmento.tcp_seq);
        if (isNaN(seq)) return;
        const ocupa = TIPOS_QUE_OCUPAM_UM_NUMERO.includes(segmento.type) ? 1 : tamanhoEmBytes(segmento.payload);
        this.ack = seq + ocupa;
    }

    receberEmClosed(tipo) {
        if (tipo !== "SYN") return;
        this.mudarEstado("SYN_RCVD");
        this.agendar(() => this.enviar("SYN-ACK"), ATRASO_RESPOSTA);
    }

    receberEmSynSent(tipo) {
        if (tipo === "SYN-ACK") {
            this.mudarEstado("ESTABLISHED");
            this.agendar(() => this.enviar("ACK"), ATRASO_RESPOSTA);
        } else if (tipo === "SYN") {
            this.registrar("Abertura simultânea: os dois lados enviaram SYN.", "system");
            this.mudarEstado("SYN_RCVD");
            this.agendar(() => this.enviar("SYN-ACK"), ATRASO_RESPOSTA);
        }
    }

    receberEmSynRcvd(tipo) {
        if (tipo === "ACK" || tipo === "SYN-ACK") this.mudarEstado("ESTABLISHED");
    }

    receberEmEstablished(tipo, segmento) {
        if (tipo === "DATA") this.aoReceberDados(segmento.payload);
        if (tipo !== "FIN") return;

        // Encerramento passivo: confirma o FIN do parceiro e depois envia o próprio FIN
        this.mudarEstado("CLOSE_WAIT");
        this.agendar(() => {
            this.enviar("ACK");
            this.agendar(() => {
                this.mudarEstado("LAST_ACK");
                this.enviar("FIN");
            }, ATRASO_FIN_PASSIVO);
        }, ATRASO_ACK_DO_FIN);
    }

    receberEmFinWait1(tipo) {
        if (tipo === "ACK") {
            this.mudarEstado("FIN_WAIT_2");
        } else if (tipo === "FIN") {
            this.registrar("Encerramento simultâneo: os dois lados enviaram FIN.", "system");
            this.enviar("ACK");
            this.mudarEstado("CLOSING");
        }
    }

    receberEmFinWait2(tipo) {
        if (tipo !== "FIN") return;
        this.enviar("ACK");
        this.entrarEmTimeWait();
    }

    receberEmLastAck(tipo) {
        if (tipo === "ACK") this.reiniciar();
    }

    receberEmClosing(tipo) {
        if (tipo === "ACK") this.entrarEmTimeWait();
    }

    entrarEmTimeWait() {
        this.mudarEstado("TIME_WAIT");
        this.agendar(() => this.reiniciar(), DURACAO_TIME_WAIT);
    }

    // ENVIO DE SEGMENTOS

    enviar(tipo, payload = "") {
        const segmento = {
            type: tipo,
            payload,
            tcp_seq: this.seqDoProximoSegmento(tipo),
            tcp_ack: (tipo === "SYN") ? 0 : this.ack,   // só o SYN inicial vai sem ACK
            tcp_sport: this.porta,
            tcp_dport: this.portaParceiro || 0
        };
        this.avancarSeq(tipo, payload);
        this.registrar(this.descreverSegmento("TX", segmento), "sent");
        this.aoEnviar(segmento);
    }

    // Na abertura simultânea, o SYN-ACK repete o ISN do SYN que este lado já enviou
    seqDoProximoSegmento(tipo) {
        return (tipo === "SYN-ACK" && this.synEnviado) ? this.seq - 1 : this.seq;
    }

    avancarSeq(tipo, payload) {
        if (tipo === "DATA") this.seq += tamanhoEmBytes(payload);
        const primeiroSyn = (tipo === "SYN" || tipo === "SYN-ACK") && !this.synEnviado;
        if (primeiroSyn) { this.seq++; this.synEnviado = true; }
        if (tipo === "FIN") this.seq++;
    }

    // APOIO

    mudarEstado(novoEstado) {
        const anterior = this.estado;
        this.estado = novoEstado;
        if (anterior !== novoEstado) this.registrar(`Estado: ${anterior} → ${novoEstado}`, "state");
        this.aoMudarEstado(novoEstado, anterior);
    }

    zerarNumeracao() {
        this.seq = sortearNumeroInicial();
        this.ack = 0;
        this.synEnviado = false;
    }

    agendar(acao, atraso) {
        const id = setTimeout(() => { this.temporizadores.delete(id); acao(); }, atraso);
        this.temporizadores.add(id);
    }

    cancelarTemporizadores() {
        this.temporizadores.forEach(clearTimeout);
        this.temporizadores.clear();
    }

    descreverSegmento(direcao, s) {
        return `${direcao} [${s.type}] SEQ=${s.tcp_seq} ACK=${s.tcp_ack} LEN=${tamanhoEmBytes(s.payload)}`;
    }
}
