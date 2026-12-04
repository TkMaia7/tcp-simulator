// DIAGRAMA DE SEQUÊNCIA AO VIVO
// Desenha a conversa como nos livros de redes: uma linha vertical para cada lado,
// o tempo descendo e uma seta inclinada para cada segmento, com tipo, SEQ e ACK.
// Cada acontecimento ocupa uma linha nova, na ordem em que este lado o observou.

const SVG_NS = "http://www.w3.org/2000/svg";

const DIAGRAMA = {
    largura: 320,
    xVoce: 75,
    xParceiro: 245,
    topo: 34,            // espaço para os nomes no alto
    alturaSeta: 40,      // altura de uma linha com seta
    quedaDaSeta: 16,     // quanto a seta desce: o segmento leva tempo para atravessar
    alturaNota: 22       // altura de uma linha com mudança de estado
};

const diagrama = {
    svg: null,
    caixa: null,
    proximoY: DIAGRAMA.topo,
    ultimoEstado: { voce: null, parceiro: null }   // o parceiro reenvia o estado ao anunciar presença
};

function iniciarDiagrama() {
    diagrama.caixa = document.getElementById("diagrama-sequencia");
    diagrama.svg = document.createElementNS(SVG_NS, "svg");
    diagrama.svg.setAttribute("class", "diagrama-svg");
    diagrama.caixa.appendChild(diagrama.svg);
    limparDiagrama();
}

function limparDiagrama() {
    diagrama.svg.replaceChildren(criarPontaDeSeta());
    diagrama.proximoY = DIAGRAMA.topo;
    desenharTexto(DIAGRAMA.xVoce, 16, "Você", "diagrama-nome");
    desenharTexto(DIAGRAMA.xParceiro, 16, "Parceiro", "diagrama-nome");
    diagrama.linhasDeVida = [DIAGRAMA.xVoce, DIAGRAMA.xParceiro].map(x =>
        desenharLinha(x, DIAGRAMA.topo - 10, x, DIAGRAMA.topo, "diagrama-linha-de-vida"));
    ajustarAltura();
}

// sentido: "enviado" (Você → Parceiro) ou "recebido" (Parceiro → Você)
function registrarSegmentoNoDiagrama(segmento, sentido) {
    const enviado = sentido === "enviado";
    const xOrigem = enviado ? DIAGRAMA.xVoce : DIAGRAMA.xParceiro;
    const xDestino = enviado ? DIAGRAMA.xParceiro : DIAGRAMA.xVoce;
    const yInicio = diagrama.proximoY + 18;
    const yFim = yInicio + DIAGRAMA.quedaDaSeta;

    const seta = desenharLinha(xOrigem, yInicio, xDestino, yFim, `diagrama-seta ${segmento.type}`);
    seta.setAttribute("marker-end", "url(#diagrama-ponta)");

    const meioX = (xOrigem + xDestino) / 2;
    const rotulo = desenharTexto(meioX, yInicio + 2, descreverSegmento(segmento), `diagrama-rotulo ${segmento.type}`);
    rotulo.setAttribute("transform", `rotate(${inclinacaoEmGraus(xOrigem, xDestino)} ${meioX} ${yInicio + 2})`);

    avancar(DIAGRAMA.alturaSeta);
}

// lado: "voce" ou "parceiro"
function registrarEstadoNoDiagrama(lado, estado) {
    if (!estado || estado === "SEM_PARCEIRO" || diagrama.ultimoEstado[lado] === estado) return;
    diagrama.ultimoEstado[lado] = estado;
    const ehVoce = lado === "voce";
    const x = ehVoce ? DIAGRAMA.xVoce - 6 : DIAGRAMA.xParceiro + 6;
    const texto = desenharTexto(x, diagrama.proximoY + 15, estado, `diagrama-estado ${estado}`);
    texto.setAttribute("text-anchor", ehVoce ? "end" : "start");
    avancar(DIAGRAMA.alturaNota);
}

function descreverSegmento(segmento) {
    const partes = [segmento.type, `SEQ=${segmento.tcp_seq}`];
    if (segmento.type !== "SYN") partes.push(`ACK=${segmento.tcp_ack}`);
    if (segmento.type === "DATA") partes.push(`LEN=${tamanhoEmBytes(segmento.payload)}`);
    return partes.join(" ");
}

function inclinacaoEmGraus(xOrigem, xDestino) {
    const graus = Math.atan2(DIAGRAMA.quedaDaSeta, Math.abs(xDestino - xOrigem)) * 180 / Math.PI;
    return xDestino > xOrigem ? graus : -graus;
}

// Estica as linhas de vida até a nova linha e rola para mostrar o acontecimento mais recente
function avancar(altura) {
    diagrama.proximoY += altura;
    diagrama.linhasDeVida.forEach(linha => linha.setAttribute("y2", diagrama.proximoY));
    ajustarAltura();
    diagrama.caixa.scrollTop = diagrama.caixa.scrollHeight;
}

function ajustarAltura() {
    const altura = diagrama.proximoY + 10;
    diagrama.svg.setAttribute("viewBox", `0 0 ${DIAGRAMA.largura} ${altura}`);
    diagrama.svg.setAttribute("height", altura);
}

function criarPontaDeSeta() {
    const defs = document.createElementNS(SVG_NS, "defs");
    const marcador = document.createElementNS(SVG_NS, "marker");
    Object.entries({ id: "diagrama-ponta", viewBox: "0 0 10 10", refX: "9", refY: "5",
        markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" })
        .forEach(([nome, valor]) => marcador.setAttribute(nome, valor));
    const ponta = document.createElementNS(SVG_NS, "path");
    ponta.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
    ponta.setAttribute("class", "diagrama-ponta");
    marcador.appendChild(ponta);
    defs.appendChild(marcador);
    return defs;
}

function desenharLinha(x1, y1, x2, y2, classe) {
    const linha = document.createElementNS(SVG_NS, "line");
    Object.entries({ x1, y1, x2, y2, class: classe }).forEach(([nome, valor]) => linha.setAttribute(nome, valor));
    diagrama.svg.appendChild(linha);
    return linha;
}

function desenharTexto(x, y, conteudo, classe) {
    const texto = document.createElementNS(SVG_NS, "text");
    Object.entries({ x, y, class: classe, "text-anchor": "middle" }).forEach(([nome, valor]) => texto.setAttribute(nome, valor));
    texto.textContent = conteudo;
    diagrama.svg.appendChild(texto);
    return texto;
}
