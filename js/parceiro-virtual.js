// PARCEIRO VIRTUAL (modo solo)
// Faz o papel do colega usando a MESMA máquina de estados (ExtremidadeTcp) e o MESMO receptor
// do laboratório (ReceptorCaos). Ele não toma iniciativa: só responde ao que o aluno faz.

// Tempo para o parceiro virtual "responder" uma mensagem recebida
const ATRASO_DA_RESPOSTA_VIRTUAL = 1500;

class ParceiroVirtual {
    /** @param {function} entregarAoAluno  recebe cada mensagem que o parceiro envia ao aluno */
    constructor(entregarAoAluno) {
        this.entregar = (mensagem) => setTimeout(() => entregarAoAluno(mensagem), 0);

        this.tcp = new ExtremidadeTcp({
            porta: sortearPortaDinamica(),
            aoEnviar: (segmento) => this.entregar(segmento),
            aoMudarEstado: (estado) => this.entregar({ type: "STATE_INFO", estado }),
            aoReceberDados: (texto) => this.responder(texto)
        });

        this.receptor = new ReceptorCaos({
            enviarAck: (numero) => this.entregar({
                type: "CHAOS_SPAWN",
                payload: { id: gerarId("ack"), seq: numero, type: "ACK", isCorrupted: false }
            }),
            aoAtualizarBuffer: (seqs) => this.entregar({ type: "CHAOS_BUFFER_SYNC", payload: { seqs } }),
            registrar: (texto, tipo) => this.entregar({ type: "CHAOS_LOG", texto, tipo }),
            sinalizar: (corrompido) => this.entregar({ type: "CHAOS_FLASH", corrompido })
        });
    }

    // Informa porta e estado ao aluno, como faz um colega ao entrar na sala
    apresentar() {
        this.entregar({ type: "PORT_INFO", port: this.tcp.porta });
        this.entregar({ type: "STATE_INFO", estado: this.tcp.estado });
    }

    receber(mensagem) {
        if (mensagem.type === "PORT_INFO") this.tcp.portaParceiro = mensagem.port;
        else if (mensagem.type === "CHAOS_SYNC" && mensagem.action === "OPEN") this.receptor.reiniciar();
        else if (ehSegmentoTcp(mensagem)) this.receberSegmento(mensagem);
        // Pausas e edições do laboratório não exigem resposta: o parceiro reage aos pacotes quando eles chegam
    }

    // Como na dupla, o segmento só é processado depois de atravessar o cabo na tela do aluno
    receberSegmento(segmento) {
        setTimeout(() => this.tcp.receber(segmento), DURACAO_TRAVESSIA);
    }

    receberNoLaboratorio(pacote) {
        if (pacote.tipo === "DATA") this.receptor.receber({ seq: pacote.seq, corrompido: pacote.corrompido });
    }

    // Responde dizendo quantos bytes recebeu: assim o aluno vê o SEQ do parceiro avançar também
    responder(texto) {
        setTimeout(() => {
            this.tcp.enviarDados(`Recebi ${tamanhoEmBytes(texto)} bytes: "${texto}"`);
        }, ATRASO_DA_RESPOSTA_VIRTUAL);
    }
}

function entrarNoModoSolo() {
    canal.parceiroVirtual = new ParceiroVirtual(tratarMensagemDoParceiro);
    mostrarSimulador("Modo solo");
    atualizarStatusDaSala("Parceiro virtual", "ok");
    registrarEvento("Modo solo: o parceiro virtual responde automaticamente.");
    anunciarPresenca();
    canal.parceiroVirtual.apresentar();
}
