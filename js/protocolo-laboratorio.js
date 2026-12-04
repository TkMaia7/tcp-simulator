// PROTOCOLO DO LABORATÓRIO DO CAOS
// Regras de confirmação e retransmissão, separadas da animação (laboratorio.js).
// No laboratório, cada segmento representa 100 bytes: os números de sequência avançam de 100 em 100.

const SEQ_INICIAL_LABORATORIO = 1000;
const BYTES_POR_SEGMENTO = 100;
const TEMPO_LIMITE_RETRANSMISSAO = 10000; // ms de simulação
const MAXIMO_DE_RETRANSMISSOES = 3;

// Lado que envia: guarda os segmentos sem confirmação e decide quando retransmitir
class EmissorCaos {
    constructor() { this.limpar(); }

    limpar() { this.pendentes = new Map(); }

    get quantidadePendente() { return this.pendentes.size; }

    registrarEnvio(seq, agora) {
        this.pendentes.set(seq, { enviadoEm: agora, tentativas: 0 });
    }

    // ACK cumulativo: o número é o próximo SEQ esperado e confirma todos os segmentos anteriores
    receberAck(numeroAck) {
        const confirmados = [...this.pendentes.keys()].filter(seq => seq < numeroAck);
        confirmados.forEach(seq => this.pendentes.delete(seq));
        return {
            quantidadeConfirmada: confirmados.length,
            duplicado: confirmados.length === 0 && this.pendentes.size > 0
        };
    }

    /**
     * Temporizador único, como no TCP: só o segmento mais antigo sem confirmação é observado.
     * @returns {{retransmitir: number}|{falhou: number}|null}
     */
    verificarTempoEsgotado(agora) {
        const maisAntigo = Math.min(...this.pendentes.keys());
        const registro = this.pendentes.get(maisAntigo);
        if (!registro || agora - registro.enviadoEm <= TEMPO_LIMITE_RETRANSMISSAO) return null;

        if (registro.tentativas >= MAXIMO_DE_RETRANSMISSOES) {
            this.limpar();
            return { falhou: maisAntigo };
        }
        registro.tentativas++;
        // Ao retransmitir, o temporizador recomeça para todos os pendentes
        this.pendentes.forEach(r => { r.enviadoEm = agora; });
        return { retransmitir: maisAntigo };
    }
}

// Lado que recebe: entrega em ordem, guarda no buffer o que chega adiantado e responde com ACK cumulativo
class ReceptorCaos {
    /**
     * @param {object} saidas
     * @param {function} saidas.enviarAck          recebe o número do ACK a enviar
     * @param {function} saidas.aoAtualizarBuffer  recebe a lista ordenada de SEQs no buffer
     * @param {function} saidas.registrar          recebe (texto, tipo) para o log do laboratório
     * @param {function} saidas.sinalizar          recebe true quando um segmento chega corrompido
     */
    constructor({ enviarAck, aoAtualizarBuffer, registrar, sinalizar }) {
        Object.assign(this, { enviarAck, aoAtualizarBuffer, registrar, sinalizar });
        this.reiniciar();
    }

    reiniciar() {
        this.proximoEsperado = SEQ_INICIAL_LABORATORIO;
        this.buffer = new Set();
        this.entregues = new Set();
    }

    get seqsNoBuffer() { return ordenarNumeros([...this.buffer]); }

    receber({ seq, corrompido }) {
        // Segmento corrompido é descartado sem ACK: o remetente só percebe pelo tempo esgotado
        if (corrompido) {
            this.registrar(`RX: SEQ ${seq} corrompido. Descartando.`, "error");
            this.sinalizar(true);
            return;
        }
        if (this.entregues.has(seq)) {
            this.registrar(`RX: SEQ ${seq} duplicado. Repetindo ACK ${this.proximoEsperado}.`, "warn");
        } else if (seq === this.proximoEsperado) {
            this.entregarEmOrdem(seq);
        } else if (seq > this.proximoEsperado) {
            this.guardarNoBuffer(seq);
        }
        this.enviarAck(this.proximoEsperado);
    }

    entregarEmOrdem(seq) {
        this.entregar(seq);
        while (this.buffer.has(this.proximoEsperado)) {
            this.registrar(`BUFFER: retirando SEQ ${this.proximoEsperado}.`, "recv");
            this.buffer.delete(this.proximoEsperado);
            this.entregar(this.proximoEsperado);
        }
        this.aoAtualizarBuffer(this.seqsNoBuffer);
    }

    guardarNoBuffer(seq) {
        this.registrar(`RX: SEQ ${seq} fora de ordem. Guardando no buffer e repetindo ACK ${this.proximoEsperado}.`, "warn");
        this.buffer.add(seq);
        this.aoAtualizarBuffer(this.seqsNoBuffer);
    }

    entregar(seq) {
        this.registrar(`RX: SEQ ${seq} processado.`, "recv");
        this.entregues.add(seq);
        this.sinalizar(false);
        this.proximoEsperado += BYTES_POR_SEGMENTO;
    }
}
