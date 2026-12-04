// LABORATÓRIO DO CAOS: animação dos pacotes, pausa, edição e buffer na tela
// As regras de ACK e retransmissão ficam em protocolo-laboratorio.js.

// A velocidade é dada para um quadro de 16 ms e ajustada ao tempo real de cada quadro
const VELOCIDADE_DO_PACOTE = 0.4;       // % do cabo por quadro de referência (≈ 3,8 s de ponta a ponta)
const QUADRO_DE_REFERENCIA_MS = 16;
const MAIOR_PASSO_MS = 50;              // evita um salto quando a aba volta do segundo plano
const INTERVALO_ENTRE_ENVIOS = 1000;
const CHEGADA_NA_DIREITA = 96;          // posição (%) em que o pacote alcança o nó do parceiro
const CHEGADA_NA_ESQUERDA = 4;

const lab = {
    ativo: false,
    pausado: false,
    pausadoPor: null,
    tempo: 0,               // relógio da simulação (ms); para quando a simulação é pausada
    pacotes: [],            // pacotes no cabo: { id, seq, tipo, deMim, corrompido, x, el }
    filaDeEnvio: [],
    proximoSeq: SEQ_INICIAL_LABORATORIO,
    tamanhoDaRajada: 5,
    enviandoRajada: false,
    idDoQuadro: null
};

const telaLab = {
    tela: document.getElementById("chaos-screen"),
    camadaDePacotes: document.getElementById("chaos-packet-layer"),
    listaDeEdicao: document.getElementById("active-packet-list"),
    areaDeEdicao: document.getElementById("chaos-editor-area"),
    log: document.getElementById("chaos-log-container"),
    botaoPausa: document.getElementById("btn-pause-toggle"),
    botaoDisparo: document.getElementById("btn-fire-burst"),
    nos: document.querySelectorAll(".chaos-stage .node-icon")   // [0] = você, [1] = parceiro
};

const emissorLab = new EmissorCaos();
const receptorLab = new ReceptorCaos({
    enviarAck: (numero) => lancarNoCabo(novoPacote("ACK", numero)),
    aoAtualizarBuffer: (seqs) => {
        renderizarBuffer("esquerda", seqs);
        canal.enviar({ type: "CHAOS_BUFFER_SYNC", payload: { seqs } });
    },
    registrar: registrarNoLaboratorio,
    sinalizar: (corrompido) => piscarNo("esquerda", corrompido)
});

// ABRIR E FECHAR (sempre juntos nos dois lados)

function alternarLaboratorio() { definirLaboratorioAtivo(!lab.ativo, true); }

function definirLaboratorioAtivo(ativar, avisarParceiro) {
    if (lab.ativo === ativar) return;
    if (ativar) abrirLaboratorio(); else fecharLaboratorio();
    if (avisarParceiro) canal.enviar({ type: "CHAOS_SYNC", action: ativar ? "OPEN" : "CLOSE" });
}

function abrirLaboratorio() {
    Object.assign(lab, {
        ativo: true, tempo: 0, pacotes: [], filaDeEnvio: [],
        proximoSeq: SEQ_INICIAL_LABORATORIO, enviandoRajada: false
    });
    emissorLab.limpar();
    receptorLab.reiniciar();
    telaLab.camadaDePacotes.innerHTML = "";
    renderizarBuffer("esquerda", []);
    renderizarBuffer("direita", []);
    telaLab.log.innerHTML = "<div class='log-entry system'>--- Laboratório do Caos iniciado ---</div>";

    tela.simulador.style.display = "none";
    telaLab.tela.style.display = "block";
    aplicarPausa(false, null);
    iniciarMotor();
}

function fecharLaboratorio() {
    lab.ativo = false;
    telaLab.tela.style.display = "none";
    tela.simulador.style.display = "block";
    cancelAnimationFrame(lab.idDoQuadro);
    lab.idDoQuadro = null;
}

// MOTOR DA SIMULAÇÃO

function iniciarMotor() {
    if (lab.idDoQuadro) return;
    let instanteAnterior = null;
    function quadro(agora) {
        if (!lab.ativo) { lab.idDoQuadro = null; return; }
        // Usa o tempo real entre quadros: a simulação anda igual em monitores de 60 Hz ou 144 Hz
        const passo = (instanteAnterior === null) ? QUADRO_DE_REFERENCIA_MS : Math.min(agora - instanteAnterior, MAIOR_PASSO_MS);
        instanteAnterior = agora;
        avancarSimulacao(passo);
        lab.idDoQuadro = requestAnimationFrame(quadro);
    }
    lab.idDoQuadro = requestAnimationFrame(quadro);
}

function avancarSimulacao(passo) {
    if (lab.pausado) return;
    lab.tempo += passo;
    lancarProximoDaFila();
    moverPacotes(passo);
    if (lab.enviandoRajada && lab.filaDeEnvio.length === 0) lab.enviandoRajada = false;
    verificarRetransmissao();
    atualizarBotaoDisparo();
}

function lancarProximoDaFila() {
    const proximo = lab.filaDeEnvio[0];
    if (!proximo || lab.tempo < proximo.lancarEm) return;
    lab.filaDeEnvio.shift();
    if (lab.filaDeEnvio.length > 0) lab.filaDeEnvio[0].lancarEm = lab.tempo + INTERVALO_ENTRE_ENVIOS;
    lancarNoCabo(proximo);
    emissorLab.registrarEnvio(proximo.seq, lab.tempo);
}

function moverPacotes(passo) {
    const deslocamento = VELOCIDADE_DO_PACOTE * passo / QUADRO_DE_REFERENCIA_MS;
    for (let i = lab.pacotes.length - 1; i >= 0; i--) {
        const pacote = lab.pacotes[i];
        pacote.x += pacote.deMim ? deslocamento : -deslocamento;
        const chegou = pacote.deMim ? pacote.x >= CHEGADA_NA_DIREITA : pacote.x <= CHEGADA_NA_ESQUERDA;
        if (chegou) tratarChegada(pacote, i);
        else pacote.el.style.left = `${pacote.x}%`;
    }
}

function tratarChegada(pacote, indice) {
    lab.pacotes.splice(indice, 1);
    pacote.el.remove();
    if (pacote.deMim) { canal.notificarChegadaAoParceiro(pacote); return; }
    if (pacote.tipo === "ACK") receberAck(pacote.seq);
    else receptorLab.receber({ seq: pacote.seq, corrompido: pacote.corrompido });
}

function receberAck(numero) {
    const resultado = emissorLab.receberAck(numero);
    if (resultado.quantidadeConfirmada > 0) {
        registrarNoLaboratorio(`TX: ACK ${numero} recebido (confirma até o SEQ ${numero - BYTES_POR_SEGMENTO}).`, "ack");
    } else if (resultado.duplicado) {
        registrarNoLaboratorio(`TX: ACK ${numero} duplicado: o receptor ainda espera o SEQ ${numero}.`, "warn");
    }
}

function verificarRetransmissao() {
    const decisao = emissorLab.verificarTempoEsgotado(lab.tempo);
    if (!decisao) return;
    if (decisao.falhou) {
        registrarNoLaboratorio(`TX: falha no SEQ ${decisao.falhou} após ${MAXIMO_DE_RETRANSMISSOES} retransmissões. Envio interrompido.`, "error");
        return;
    }
    registrarNoLaboratorio(`TX: tempo esgotado para o SEQ ${decisao.retransmitir}. Retransmitindo...`, "warn");
    lancarNoCabo(novoPacote("DATA", decisao.retransmitir));
}

// PACOTES NO CABO

function novoPacote(tipo, seq) {
    return { id: gerarId(tipo.toLowerCase()), seq, tipo, deMim: true, corrompido: false, x: 0 };
}

// Coloca um pacote deste lado no cabo e avisa o parceiro, que desenha a mesma viagem no sentido oposto
function lancarNoCabo(pacote) {
    desenharPacote(pacote);
    canal.enviar({
        type: "CHAOS_SPAWN",
        payload: { id: pacote.id, seq: pacote.seq, type: pacote.tipo, isCorrupted: pacote.corrompido }
    });
}

function receberPacoteDoParceiro(dados) {
    desenharPacote({ id: dados.id, seq: dados.seq, tipo: dados.type, deMim: false, corrompido: dados.isCorrupted, x: 100 });
}

function desenharPacote(pacote) {
    const el = document.createElement("div");
    el.className = `packet ${pacote.tipo}`;
    if (!pacote.deMim) el.classList.add("peer");
    if (pacote.corrompido) el.classList.add("corrupted");
    el.textContent = (pacote.tipo === "ACK") ? "ACK" : pacote.seq;
    el.style.left = `${pacote.x}%`;
    telaLab.camadaDePacotes.appendChild(el);
    lab.pacotes.push({ ...pacote, el });
}

function dispararRajada() {
    if (lab.pausado || lab.enviandoRajada || emissorLab.quantidadePendente > 0) return;
    lab.enviandoRajada = true;
    registrarNoLaboratorio(`TX: rajada de ${lab.tamanhoDaRajada} segmentos iniciada.`, "system");
    for (let i = 0; i < lab.tamanhoDaRajada; i++) {
        lab.filaDeEnvio.push({ ...novoPacote("DATA", lab.proximoSeq), lancarEm: lab.tempo });
        lab.proximoSeq += BYTES_POR_SEGMENTO;
    }
    atualizarBotaoDisparo();
}

function escolherTamanhoDaRajada(quantidade, botao) {
    lab.tamanhoDaRajada = quantidade;
    document.querySelectorAll(".btn-opt").forEach(b => b.classList.remove("selected"));
    botao.classList.add("selected");
}

// BUFFER NA TELA

function renderizarBuffer(lado, seqs) {
    const no = telaLab.nos[lado === "esquerda" ? 0 : 1];
    const anterior = no.querySelector(".chaos-buffer-zone");
    if (anterior) anterior.remove();
    if (!seqs || seqs.length === 0) return;

    const zona = document.createElement("div");
    zona.className = `chaos-buffer-zone ${lado === "esquerda" ? "left" : "right"} visible`;
    ordenarNumeros(seqs).forEach(seq => {
        const pacote = document.createElement("div");
        pacote.className = (lado === "esquerda") ? "packet buffered" : "packet buffered peer";
        pacote.textContent = seq;
        zona.appendChild(pacote);
    });
    no.appendChild(zona);
}

// PAUSA (só quem pausou pode continuar)

function solicitarPausa() {
    if (lab.pausado && lab.pausadoPor !== meuId) return;
    const pausar = !lab.pausado;
    canal.enviar({ type: "CHAOS_PAUSE", is_paused: pausar, paused_by: meuId });
    aplicarPausa(pausar, meuId);
}

function aplicarPausa(pausado, quemPausou) {
    lab.pausado = pausado;
    lab.pausadoPor = quemPausou;
    atualizarBotaoDisparo();
    telaLab.areaDeEdicao.classList.remove("blocked");
    telaLab.botaoPausa.disabled = false;

    if (!pausado) {
        telaLab.botaoPausa.innerHTML = `${ICONES.pausar} PAUSAR TUDO`;
        telaLab.botaoPausa.style.backgroundColor = "var(--cor-vermelho)";
        telaLab.botaoPausa.style.color = "";
        telaLab.areaDeEdicao.classList.add("hidden");
        return;
    }
    const fuiEu = (quemPausou === meuId);
    telaLab.botaoPausa.innerHTML = fuiEu ? `${ICONES.continuar} CONTINUAR` : `${ICONES.cadeado} PARCEIRO EDITANDO`;
    telaLab.botaoPausa.style.backgroundColor = fuiEu ? "var(--cor-verde)" : "var(--cor-superficie-elevada)";
    // Desabilitado, o botão herdaria a cor apagada do CSS global e o texto sumiria no fundo
    telaLab.botaoPausa.style.color = fuiEu ? "" : "var(--cor-texto-secundario)";
    telaLab.botaoPausa.disabled = !fuiEu;
    telaLab.areaDeEdicao.classList.remove("hidden");
    if (fuiEu) renderizarEditor();
    else telaLab.areaDeEdicao.classList.add("blocked");
}

// EDIÇÃO DE PACOTES (com o tempo parado)

const BOTOES_DE_EDICAO = [
    { acao: "swap", deslocamento: -1, icone: ICONES.paraTras, titulo: "Mover para trás" },
    { acao: "swap", deslocamento: 1, icone: ICONES.paraFrente, titulo: "Mover para frente" },
    { acao: "corrupt", icone: ICONES.corromper, titulo: "Corromper", classe: "btn-corrupt" },
    { acao: "dup", icone: ICONES.duplicar, titulo: "Duplicar" },
    { acao: "del", icone: ICONES.excluir, titulo: "Excluir" }
];

function renderizarEditor() {
    const segmentos = lab.pacotes.filter(p => p.tipo === "DATA");
    if (segmentos.length === 0) {
        telaLab.listaDeEdicao.innerHTML = '<div class="empty-msg">Nenhum pacote.</div>';
        return;
    }
    telaLab.listaDeEdicao.innerHTML = "";
    segmentos.forEach(p => telaLab.listaDeEdicao.appendChild(criarCartaoDePacote(p)));
}

function criarCartaoDePacote(pacote) {
    const indice = lab.pacotes.indexOf(pacote);
    const cartao = document.createElement("div");
    cartao.className = pacote.deMim ? "packet-card" : "packet-card is-peer";
    const botoes = pacote.deMim
        ? BOTOES_DE_EDICAO.map(b => `<button class="btn-icon ${b.classe || ""}" data-acao="${b.acao}" data-indice="${indice}" data-deslocamento="${b.deslocamento || 0}" title="${b.titulo}">${b.icone}</button>`).join("")
        : `<span title="Somente quem enviou pode editar">${ICONES.cadeado}</span>`;
    cartao.innerHTML = `<div class="packet-info">SEQ ${pacote.seq}</div><div class="packet-actions">${botoes}</div>`;
    return cartao;
}

// Um único ouvinte na lista atende todos os botões, inclusive os recriados a cada renderização
function aoClicarNaListaDeEdicao(evento) {
    const botao = evento.target.closest("button[data-acao]");
    if (!botao) return;
    editarPacote(botao.dataset.acao, Number(botao.dataset.indice), Number(botao.dataset.deslocamento));
}

function editarPacote(acao, indice, deslocamento) {
    const pacote = lab.pacotes[indice];
    if (!pacote || !pacote.deMim) return;
    const destino = lab.pacotes[indice + deslocamento];
    if (acao === "swap" && (!destino || destino.tipo !== "DATA")) return;

    // A cópia recebe o mesmo id nos dois lados, para edições futuras encontrarem o mesmo pacote
    const edicao = { action: acao, id: pacote.id, idx1: indice, idx2: indice + deslocamento, novoId: gerarId("dup") };
    aplicarEdicao(edicao);
    canal.enviar({ type: "CHAOS_EDIT", payload: edicao });
    renderizarEditor();
}

function aplicarEdicaoRemota(edicao) {
    aplicarEdicao(edicao);
    if (lab.pausado) renderizarEditor();
}

function aplicarEdicao({ action, id, idx1, idx2, novoId }) {
    if (action === "swap") { trocarPosicoes(idx1, idx2); return; }
    let indice = lab.pacotes.findIndex(p => p.id === id);
    if (indice === -1) indice = idx1;
    const pacote = lab.pacotes[indice];
    if (!pacote) return;

    if (action === "del") {
        pacote.el.remove();
        lab.pacotes.splice(indice, 1);
    } else if (action === "corrupt") {
        pacote.corrompido = !pacote.corrompido;
        pacote.el.classList.toggle("corrupted", pacote.corrompido);
    } else if (action === "dup") {
        desenharPacote({ ...pacote, id: novoId || gerarId("dup"), x: pacote.x - 5 });
    }
}

function trocarPosicoes(indiceA, indiceB) {
    const a = lab.pacotes[indiceA];
    const b = lab.pacotes[indiceB];
    if (!a || !b) return;
    [a.x, b.x] = [b.x, a.x];
    a.el.style.left = `${a.x}%`;
    b.el.style.left = `${b.x}%`;
    lab.pacotes[indiceA] = b;
    lab.pacotes[indiceB] = a;
}

// APOIO VISUAL

function piscarNo(lado, corrompido) {
    const no = telaLab.nos[lado === "esquerda" ? 0 : 1];
    no.style.boxShadow = corrompido ? "0 0 20px var(--cor-vermelho)" : "0 0 20px var(--cor-verde)";
    setTimeout(() => { no.style.boxShadow = "none"; }, 200);
}

function atualizarBotaoDisparo() {
    const botao = telaLab.botaoDisparo;
    const pendentes = emissorLab.quantidadePendente;
    const [desabilitado, texto, cursor] =
        lab.pausado ? [true, "PAUSADO", "not-allowed"] :
        pendentes > 0 ? [true, `AGUARDANDO ACKs (${pendentes})`, "wait"] :
        lab.enviandoRajada ? [true, "ENVIANDO...", "progress"] :
        [false, "DISPARAR", "pointer"];
    botao.disabled = desabilitado;
    botao.textContent = texto;
    botao.style.cursor = cursor;
}

function registrarNoLaboratorio(texto, tipo = "system") {
    const linha = document.createElement("div");
    linha.className = `log-entry ${tipo}`;
    linha.textContent = `[${Math.floor(lab.tempo / 1000)}s] ${texto}`;
    telaLab.log.appendChild(linha);
    telaLab.log.scrollTop = telaLab.log.scrollHeight;
}
