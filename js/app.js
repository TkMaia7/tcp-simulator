
// CONFIGURAÇÃO E ESTADO GLOBAL

// Identidade e Estado da Conexão TCP Padrão
let ws;
const myId = "CLIENT_" + Math.floor(Math.random() * 10000);
let tcpState = "CLOSED";
let currentRoom = null;
let myRole = "GUEST"; 

// Porta sorteada na faixa de portas dinâmicas (49152–65535), como faz o sistema operacional
const myRealPort = Math.floor(Math.random() * (65535 - 49152 + 1)) + 49152;
// Número de sequência inicial (ISN) sorteado, como no TCP real
function sortearISN() { return Math.floor(Math.random() * 1000) + 100; }
let currentSeq = sortearISN();
let currentAck = 0;
let synConsumido = false; // true depois que este lado já gastou 1 número de sequência com o SYN

// Tamanho da carga útil em BYTES (UTF-8), não em caracteres: "ação" = 4 caracteres, 6 bytes
function tamanhoEmBytes(texto) { return texto ? new TextEncoder().encode(texto).length : 0; }

// Configurações do Laboratório do Caos
const PACKET_SPEED = 0.4;      // % do cabo percorrido a cada 16 ms (≈ 3,8 s de ponta a ponta)
const TIMEOUT_DURATION = 10000; // tempo limite de retransmissão, em ms de simulação

let simTime = 0;               
let isChaosMode = false;
let isPaused = false;
let pausedBy = null; 

let packets = [];             
let spawnQueue = [];          
let activePackets = packets;  
let myNextSeq = 1000;
let burstCount = 5;
let isBursting = false;       

let unackedData = {};         
let receivedLog = new Set();  
let chaosLoopId = null;

let receiverBuffer = {}; 
let nextExpectedSeq = 1000; 

// ÍCONES SVG (no lugar de emojis, que aparecem diferentes em cada sistema operacional)
const svg = (corpo) => `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true">${corpo}</svg>`;
const ICONES = {
    play: svg('<polygon points="6 4 20 12 6 20 6 4"/>'),
    pause: svg('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'),
    lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    up: svg('<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>'),
    down: svg('<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>'),
    zap: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
    copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    trash: svg('<polyline points="3 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M9 6V4h6v2"/>'),
    sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    lua: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>')
};

// TEMA: o escuro é o padrão; a escolha fica salva no navegador de cada aluno
const CHAVE_TEMA = "tcp-simulator-tema";
const botaoTema = document.getElementById("botao-tema");

function temaAtual() { return document.documentElement.dataset.tema === "claro" ? "claro" : "escuro"; }

function aplicarTema(tema) {
    if (tema === "claro") document.documentElement.dataset.tema = "claro";
    else delete document.documentElement.dataset.tema;
    // O botão mostra o tema para o qual ele leva
    const proximo = (tema === "claro") ? "escuro" : "claro";
    botaoTema.innerHTML = (proximo === "claro") ? ICONES.sol : ICONES.lua;
    botaoTema.title = `Mudar para o tema ${proximo}`;
    botaoTema.setAttribute("aria-label", botaoTema.title);
}

function alternarTema() {
    const novoTema = (temaAtual() === "claro") ? "escuro" : "claro";
    aplicarTema(novoTema);
    try { localStorage.setItem(CHAVE_TEMA, novoTema); } catch (e) { /* navegação privada pode bloquear o armazenamento */ }
}

aplicarTema(temaAtual());

// ELEMENTOS DO DOM

// Telas e Lobby
const lobbyScreen = document.getElementById("lobby-screen");
const workspaceScreen = document.getElementById("workspace-screen");
const roomNameInput = document.getElementById("room-name");
const roomPassInput = document.getElementById("room-pass");
const lobbyMsg = document.getElementById("lobby-msg");
const listaSalasContainer = document.getElementById("lista-salas-container");
const workspaceDiv = document.querySelector(".main-container"); 

// Simulador Padrão (Visual)
const packetLayer = document.getElementById("packet-layer");
const miniLog = document.getElementById("mini-log");
const msgInput = document.getElementById("msg-input");
const btnSend = document.getElementById("btn-send-data");
const btnHandshake = document.getElementById("btn-handshake"); 
const btnFin = document.getElementById("btn-fin"); 
const chatWindow = document.getElementById("chat-window");
const statusBadge = document.getElementById("status-client");
const remoteBadge = document.getElementById("status-server");
const wireLine = document.getElementById("wire-line");
const displayMyPort = document.getElementById("display-my-port");
const msgAguardando = document.getElementById("msg-aguardando");

// Painel Inspetor
const inspSport = document.getElementById("insp-sport");
const inspDport = document.getElementById("insp-dport");
const inspSeq = document.getElementById("insp-seq");
const inspAck = document.getElementById("insp-ack");
const inspLen = document.getElementById("insp-len");
const inspFlags = document.getElementById("insp-flags");
const inspPayload = document.getElementById("insp-payload");
const btnOpenChaos = document.getElementById("btn-open-chaos"); 

// Laboratório do Caos (Interface)
const chaosScreen = document.getElementById("chaos-screen");
const btnPauseToggle = document.getElementById("btn-pause-toggle");
const btnFireBurst = document.getElementById("btn-fire-burst");
const chaosPacketLayer = document.getElementById("chaos-packet-layer");
const activePacketList = document.getElementById("active-packet-list");
const chaosEditorArea = document.getElementById("chaos-editor-area");
const chaosLogContainer = document.getElementById("chaos-log-container");
const chaosNodes = document.querySelectorAll(".chaos-stage .node-icon"); 

// Inicialização de Estado UI
if(btnOpenChaos) btnOpenChaos.disabled = true; 

// WEBSOCKET 

// Inicia a conexão WS e define o roteamento de todas as mensagens recebidas
function conectarWS() {
    if(displayMyPort) displayMyPort.innerText = `Porta: ${myRealPort}`;
    // Aberto em localhost (teste local), usa o servidor local; no GitHub Pages, usa o servidor do Render
    const host = window.location.hostname;
    const local = (host === "localhost" || host === "127.0.0.1" || host === "");
    const url = local ? "ws://localhost:8000/ws" : "wss://tcp-simulator.onrender.com/ws";
    ws = new WebSocket(url);

    ws.onopen = () => { lobbyMsg.innerText = "Conectado. Carregando salas..."; lobbyMsg.style.color = "var(--cor-verde)"; };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);
            if (msg.original_sender_id === myId) return;

            switch (msg.type) {
                // Mensagens de Lobby
                case "ROOM_LIST": renderizarListaSalas(msg.rooms); break;
                case "ROOM_ACCEPTED":
                    entrarNoSimulador(msg.room_id);
                    myRole = msg.role;
                    if (msg.role === "HOST") {
                        logSistema("Sala criada (HOST).");
                        atualizarStatusTopo("Aguardando P2...", "var(--cor-amarelo)");
                    } else {
                        logSistema("Entrou como GUEST.");
                        notificarConexaoEstabelecida();
                        anunciarPorta(); // o HOST já está na sala e recebe a porta deste lado
                    }
                    break;
                case "ERROR": mostrarErroLobby(msg.message); break;

                // Mensagens sobre o parceiro da sala (repassadas pelo servidor)
                case "PEER_JOINED": logSistema("Parceiro entrou!"); notificarConexaoEstabelecida(); anunciarPorta(); break;
                case "PEER_LEFT":
                    if(isChaosMode) toggleChaosMode(false, false);
                    definirPortaParceiro(null);
                    mostrarModalDesconexao();
                    break;
                // Cada lado informa a sua porta ao entrar na sala, como um cliente que já conhece a porta do serviço antes do SYN
                case "PORT_INFO": definirPortaParceiro(msg.port); break;

                // Mensagens do Laboratório do Caos
                case "CHAOS_SYNC": 
                    const action = msg.payload ? msg.payload.action : msg.action;
                    if(action === "OPEN") openChaosLab(false);
                    else closeChaosLab(false);
                    break;
                case "CHAOS_SPAWN": 
                    const pktData = msg.payload;
                    createVisualPacket({ 
                        id: pktData.id,
                        seq: pktData.seq, 
                        type: pktData.type, 
                        fromMe: false, 
                        ownerId: "PEER", 
                        x: 100, 
                        isCorrupted: pktData.isCorrupted 
                    });
                    break;
                case "CHAOS_PAUSE": aplicarPausa(msg.is_paused, msg.paused_by); break;
                case "CHAOS_EDIT": 
                case "EDIT":
                    const editData = msg.payload ? msg.payload : { action: msg.action, id: msg.id, idx1: msg.idx1, idx2: msg.idx2 };
                    aplicarEdicaoRemota(editData); 
                    break;
                case "CHAOS_BUFFER_SYNC":
                    renderBufferRemote(msg.payload.seqs);
                    break;

                // Mensagens Padrão (Simulador TCP Normal)
                default: if (msg.original_sender_id !== myId && !isChaosMode) animarRecebimento(msg);
            }
        } catch (e) { console.error(e); }
    };
    ws.onerror = () => mostrarErroLobby("Erro de Conexão com o servidor.");
}

// PORTAS: cada cliente sorteia sua porta (myRealPort) e informa ao parceiro; ela vira a porta de destino dos segmentos
let peerPort = null;
const displayPeerPort = document.getElementById("display-peer-port");
function anunciarPorta() { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "PORT_INFO", port: myRealPort, original_sender_id: myId })); }
function definirPortaParceiro(porta) {
    peerPort = porta;
    if (displayPeerPort) displayPeerPort.innerText = porta ? `Porta: ${porta}` : "Porta: ...";
    if (porta) logSistema(`Porta do parceiro: ${porta}`);
}

// Envia mensagens de controle do modo Caos para o servidor
function notifyRemote(type, payload) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: type, original_sender_id: myId, payload: payload })); }

// Helper para validar estado do socket antes de enviar
function validarWS() { if(!ws || ws.readyState!==1) { mostrarErroLobby("Sem conexão."); return false;} return true; }

// SISTEMA DE LOBBY

// Atualiza a lista visual de salas no HTML
function renderizarListaSalas(salas) {
    listaSalasContainer.innerHTML = "";
    if (salas.length === 0) { listaSalasContainer.innerHTML = '<div class="empty-msg">Nenhuma sala criada.</div>'; return; }
    salas.forEach(sala => {
        const div = document.createElement("div"); div.className = "room-item";
        // textContent em vez de innerHTML: um nome de sala com <script> não é executado
        const nome = document.createElement("span"); nome.className = "room-item-name"; nome.textContent = sala;
        const acao = document.createElement("span"); acao.className = "room-item-action"; acao.textContent = "Selecionar";
        div.append(nome, acao);
        div.onclick = () => { roomNameInput.value = sala; roomPassInput.focus(); lobbyMsg.innerText = `Sala "${sala}" selecionada.`; lobbyMsg.style.color = "var(--cor-azul)"; };
        listaSalasContainer.appendChild(div);
    });
}

// Ações dos botões do Lobby
function criarSala() { if(validarWS()) ws.send(JSON.stringify({type: "CREATE_ROOM", room_id: roomNameInput.value, password: roomPassInput.value})); }
function entrarSala() { if(validarWS()) ws.send(JSON.stringify({type: "JOIN_ROOM", room_id: roomNameInput.value, password: roomPassInput.value})); }

// Feedback visual do Lobby
function mostrarErroLobby(m) { lobbyMsg.innerText=m; lobbyMsg.style.color="var(--cor-vermelho-texto)"; }

// Transição de tela Lobby / Simulador
function entrarNoSimulador(id) { currentRoom = id; lobbyScreen.style.display="none"; workspaceScreen.style.display="block"; document.getElementById("display-room-name").innerText = id; }

// SIMULADOR TCP PADRÃO 

// Máquina de estados que processa pacotes recebidos no modo normal
function processarRecebimento(pacote) {
    let seq = Number(pacote.tcp_seq);
    if (!peerPort && pacote.tcp_sport) definirPortaParceiro(pacote.tcp_sport);
    atualizarInspetor(pacote);
    logSistema(`RX [${pacote.type}] SEQ=${seq} ACK=${pacote.tcp_ack} LEN=${tamanhoEmBytes(pacote.payload)}`, "recv");
    
    // Cálculo do ACK (
    let len = tamanhoEmBytes(pacote.payload);
    if (pacote.type === "SYN" || pacote.type === "FIN" || pacote.type === "SYN-ACK") len = 1;
    if (!isNaN(pacote.tcp_seq)) currentAck = pacote.tcp_seq + len;

    // HANDSHAKE PADRÃO
    if(tcpState==="CLOSED" && pacote.type==="SYN") { 
        mudarEstado("SYN_RCVD"); 
        setTimeout(()=>enviarPacote("SYN-ACK"),1000); 
    }
    
    // SIMULTANEOUS OPEN
    else if(tcpState==="SYN_SENT") {
        if (pacote.type==="SYN-ACK") {
            // O SYN já incrementou currentSeq em enviarPacote; incrementar de novo aqui deixava o SEQ 1 acima do correto
            mudarEstado("ESTABLISHED");
            setTimeout(()=>enviarPacote("ACK"),1000); 
        } 
        else if (pacote.type === "SYN") { 
            logSistema("Simultaneous Open detectado!");
            mudarEstado("SYN_RCVD");
            setTimeout(()=>enviarPacote("SYN-ACK"), 1000);
        }
    }

    // CONCLUSÃO SIMULTÂNEA
    else if(tcpState==="SYN_RCVD") {
        if (pacote.type==="ACK" || pacote.type==="SYN-ACK") { 
            mudarEstado("ESTABLISHED"); 
        }
    }

    // CONEXÃO ESTABELECIDA
    else if(tcpState==="ESTABLISHED") {
        if(pacote.type==="DATA") adicionarNoChat(pacote.payload, "received");
        if(pacote.type==="FIN") { 
            mudarEstado("CLOSE_WAIT"); 
            setTimeout(()=>{ 
                enviarPacote("ACK"); 
                setTimeout(()=>{ 
                    mudarEstado("LAST_ACK"); 
                    enviarPacote("FIN"); 
                },1500); 
            },500); 
        }
    }

    // ENCERRAMENTO ATIVO E SIMULTANEOUS CLOSE
    else if(tcpState==="FIN_WAIT_1") {
        if (pacote.type === "ACK") { 
            mudarEstado("FIN_WAIT_2"); 
        } 
        else if (pacote.type === "FIN") { 
            logSistema("Simultaneous Close detectado!");
            enviarPacote("ACK"); 
            mudarEstado("CLOSING"); 
        }
    }

    // ESTADOS FINAIS DE ENCERRAMENTO
    else if(tcpState==="FIN_WAIT_2" && pacote.type==="FIN") {
        enviarPacote("ACK"); 
        mudarEstado("TIME_WAIT");
        setTimeout(() => resetarLocalmente(), 2000); 
    }
    else if(tcpState==="LAST_ACK" && pacote.type==="ACK") { 
        resetarLocalmente(); 
    }
    
    else if (tcpState === "CLOSING" && pacote.type === "ACK") {
        mudarEstado("TIME_WAIT");
        setTimeout(() => resetarLocalmente(), 2000);
    }
}

// Envia pacote padrão e cria animação visual
function enviarPacote(tipo, payload = "") {
    let seq = currentSeq; let ack = currentAck;
    // Só o SYN inicial vai sem ACK; o FIN carrega o ACK do que já foi recebido
    if (tipo === "SYN") ack = 0;
    // SYN-ACK de abertura simultânea: este lado já enviou o SYN, então repete o mesmo ISN
    if (tipo === "SYN-ACK" && synConsumido) seq = currentSeq - 1;
    if (tipo === "DATA") currentSeq += tamanhoEmBytes(payload);
    // SYN, SYN-ACK (quando é o primeiro SYN deste lado) e FIN consomem 1 número de sequência
    if (tipo === "SYN" || (tipo === "SYN-ACK" && !synConsumido)) { currentSeq++; synConsumido = true; }
    if (tipo === "FIN") currentSeq++;
    const pacote = { type: tipo, original_sender_id: myId, payload: payload, tcp_seq: seq, tcp_ack: ack, tcp_sport: myRealPort, tcp_dport: peerPort || 0 };
    logSistema(`TX [${tipo}] SEQ=${seq} ACK=${ack} LEN=${tamanhoEmBytes(payload)}`, "sent");
    atualizarInspetor(pacote); criarElementoPacote(tipo, "right");
    if(ws && ws.readyState===1) ws.send(JSON.stringify(pacote));
}

// Gerencia a transição de estados TCP e habilita/desabilita UI
// Frase curta exibida ao passar o mouse sobre o selo de estado
const DESCRICAO_ESTADOS = {
    CLOSED: "CLOSED: não há conexão. Clique em Conectar para enviar um SYN.",
    LISTENING: "LISTEN: o outro lado aguarda um pedido de conexão (SYN).",
    SYN_SENT: "SYN_SENT: este lado enviou o SYN e aguarda o SYN-ACK.",
    SYN_RCVD: "SYN_RCVD: recebeu um SYN, respondeu com SYN-ACK e aguarda o ACK final.",
    ESTABLISHED: "ESTABLISHED: conexão aberta; os dois lados podem enviar dados.",
    FIN_WAIT_1: "FIN_WAIT_1: este lado pediu o encerramento (FIN) e aguarda o ACK.",
    FIN_WAIT_2: "FIN_WAIT_2: o FIN foi confirmado; aguarda o FIN do outro lado.",
    CLOSE_WAIT: "CLOSE_WAIT: o outro lado pediu o encerramento; este lado confirmou e ainda pode enviar dados.",
    LAST_ACK: "LAST_ACK: este lado enviou o seu FIN e aguarda o último ACK.",
    CLOSING: "CLOSING: os dois lados enviaram FIN ao mesmo tempo; aguarda o ACK do seu FIN.",
    TIME_WAIT: "TIME_WAIT: espera um tempo antes de fechar, caso o último ACK se perca (aqui, 2 s)."
};
function aplicarDescricao(badge, estado) { if (badge) badge.title = DESCRICAO_ESTADOS[estado] || estado; }

function mudarEstado(novo) {
    const anterior = tcpState;
    tcpState = novo; statusBadge.innerText = novo; statusBadge.className = `status-badge ${novo}`;
    aplicarDescricao(statusBadge, novo);
    if (anterior !== novo) logSistema(`Estado: ${anterior} → ${novo}`, "state");
    if (novo === "ESTABLISHED") {
        wireLine.classList.add("connected"); remoteBadge.innerText = "ESTABLISHED"; remoteBadge.className="status-badge ESTABLISHED"; aplicarDescricao(remoteBadge, "ESTABLISHED");
        msgInput.disabled=false; btnSend.disabled=false; btnFin.disabled=false; btnHandshake.disabled=true;
        msgInput.placeholder="Digite mensagem..."; if(msgAguardando) msgAguardando.style.display="none"; 
        btnOpenChaos.disabled = false; 
    } else if (novo === "CLOSED") {
        wireLine.classList.remove("connected");
        remoteBadge.innerText = "LISTENING"; remoteBadge.className="status-badge"; aplicarDescricao(remoteBadge, "LISTENING");
        btnHandshake.disabled=false; btnFin.disabled=true; 
        msgInput.disabled=true; btnSend.disabled=true; btnOpenChaos.disabled = true; 
        msgInput.placeholder="Conecte para digitar..."; if(msgAguardando) msgAguardando.style.display="block";
        if(isChaosMode) toggleChaosMode(false, true);
    } else {
        btnHandshake.disabled=true; btnFin.disabled=true; msgInput.disabled=true; btnSend.disabled=true; btnOpenChaos.disabled = true;
    }
}

// Botões de Ação do Usuário
function iniciarHandshake() { if (tcpState === "CLOSED") { mudarEstado("SYN_SENT"); enviarPacote("SYN"); } }
function iniciarFin() { if (tcpState === "ESTABLISHED") { mudarEstado("FIN_WAIT_1"); enviarPacote("FIN"); } }
function enviarMensagem() { if(msgInput.value){ adicionarNoChat(msgInput.value, "sent"); enviarPacote("DATA", msgInput.value); msgInput.value=""; msgInput.focus(); } }
function resetarLocalmente() { mudarEstado("CLOSED"); currentSeq=sortearISN(); currentAck=0; synConsumido=false; atualizarInspetor({type:"-",tcp_seq:0,tcp_ack:0,payload:""}); logSistema("Conexão resetada."); }

// Helpers Visuais (Chat, Logs, Inspetor, Animação)
function atualizarInspetor(p) {
    // Reinicia a animação .flash-text (definida em simulator.css) para destacar os valores atualizados
    [inspSeq, inspAck, inspLen, inspFlags].forEach(el => { el.classList.remove("flash-text"); void el.offsetWidth; el.classList.add("flash-text"); });
    inspSeq.innerText=p.tcp_seq||0; inspAck.innerText=p.tcp_ack||0; inspLen.innerText=tamanhoEmBytes(p.payload); inspFlags.innerText=(p.type==="DATA")?"PSH":p.type; inspSport.innerText = p.tcp_sport || 0; inspDport.innerText = p.tcp_dport || 0; inspPayload.innerText = p.payload || "[Vazio]";}
// Histórico de eventos: cada linha fica registrada (limite de 200), em vez de só a última mensagem
let logInicio = null;
function logSistema(m, tipo = "system") {
    if (!miniLog) return;
    if (logInicio === null) { logInicio = Date.now(); miniLog.textContent = ""; }
    const linha = document.createElement("div");
    linha.className = `log-line ${tipo}`;
    linha.textContent = `[${((Date.now() - logInicio) / 1000).toFixed(1)}s] ${m}`;
    miniLog.appendChild(linha);
    while (miniLog.childElementCount > 200) miniLog.firstElementChild.remove();
    miniLog.scrollTop = miniLog.scrollHeight;
}
function adicionarNoChat(m,t) { const d=document.createElement("div"); d.className=`chat-msg msg-${t}`; d.textContent=m; chatWindow.appendChild(d); chatWindow.scrollTop=chatWindow.scrollHeight; }
function animarRecebimento(p) { criarElementoPacote(p.type, "left"); setTimeout(()=>processarRecebimento(p), 1500); }
function criarElementoPacote(t,d) { const el=document.createElement("div"); el.className=`packet ${t} ${d==="right"?"anim-right":"anim-left"}`; el.innerText=t; packetLayer.appendChild(el); setTimeout(()=>el.remove(), 1600); }
function atualizarStatusTopo(t,c) { const e=document.getElementById("display-status"); e.innerText=t; e.style.color=c; }
function notificarConexaoEstabelecida() { atualizarStatusTopo("Parceiro Conectado", "var(--cor-verde)"); }
function mostrarModalDesconexao() { document.getElementById("modal-overlay").style.display="flex"; atualizarStatusTopo("Parceiro Saiu", "var(--cor-vermelho-texto)"); }
function voltarLobby() { location.reload(); }
function reiniciarSala() { document.getElementById("modal-overlay").style.display="none"; resetarLocalmente(); atualizarStatusTopo("Aguardando...", "var(--cor-amarelo)"); }

// LABORATÓRIO DO CAOS

// Solicita ativação/desativação do modo caos
function requestToggleChaos() { if (isChaosMode) toggleChaosMode(false, true); else toggleChaosMode(true, true); }

// Executa a troca de modo e sincroniza com o par
function toggleChaosMode(ativar, emitirAviso) {
    if (isChaosMode === ativar) return;
    isChaosMode = ativar;
    if (isChaosMode) openChaosLab(false); else closeChaosLab(false);
    if (emitirAviso && ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "CHAOS_SYNC", action: isChaosMode ? "OPEN" : "CLOSE", original_sender_id: myId }));
}

// Inicializa variáveis e interface do laboratório
function openChaosLab(notify) {
    isChaosMode = true;
    simTime = 0;
    packets = [];
    spawnQueue = [];
    receivedLog = new Set(); 
    unackedData = {}; 
    receiverBuffer = {}; 
    nextExpectedSeq = 1000;
    myNextSeq = 1000; // o remetente recomeça junto com o receptor; antes, ao reabrir o laboratório, tudo ficava preso no buffer
    isBursting = false;
    chaosPacketLayer.innerHTML = "";
    
    if (chaosLoopId) { cancelAnimationFrame(chaosLoopId); chaosLoopId = null; }

    if(chaosLogContainer) chaosLogContainer.innerHTML = "<div class='log-entry system'>--- Laboratório do Caos iniciado ---</div>";
    
    workspaceScreen.style.display = "none"; 
    chaosScreen.style.display = "block";    
    btnPauseToggle.disabled = false;
    aplicarPausa(false, null);
    startChaosEngine(); 
}

// Encerra o laboratório e limpa o loop
function closeChaosLab(notify) {
    isChaosMode = false;
    chaosScreen.style.display = "none";
    workspaceScreen.style.display = "block"; 
    cancelAnimationFrame(chaosLoopId);
    chaosLoopId = null;
}

// LABORATÓRIO DO CAOS - MOTOR E FÍSICA


// Loop principal de animação 
function startChaosEngine() {
    if (chaosLoopId) return;
    let ultimoQuadro = null;
    function loop(agora) {
        if (isChaosMode) {
            // Tempo real decorrido desde o quadro anterior: a simulação anda igual em monitores de 60 Hz ou 144 Hz.
            // O limite de 50 ms evita um salto quando a aba fica em segundo plano.
            const dt = (ultimoQuadro === null || agora === undefined) ? 16 : Math.min(agora - ultimoQuadro, 50);
            if (agora !== undefined) ultimoQuadro = agora;
            updatePhysics(dt);
            chaosLoopId = requestAnimationFrame(loop);
        }
    }
    chaosLoopId = requestAnimationFrame(loop);
}

// Atualiza posições, gerencia spawn de rajadas e tempo (dt = milissegundos reais desde o último quadro)
function updatePhysics(dt = 16) {
    if (isPaused) return;

    simTime += dt;

    // Geração de Pacotes
    if (spawnQueue.length > 0) {
        if (simTime >= spawnQueue[0].spawnAfter) {
            const next = spawnQueue.shift();
            if (!next.id) next.id = "pkt_" + Math.random().toString(36).substr(2, 9);
            if (spawnQueue.length > 0) spawnQueue[0].spawnAfter = simTime + 1000;
            
            createVisualPacket(next);
            
            notifyRemote("CHAOS_SPAWN", { 
                id: next.id,       
                seq: next.seq, 
                type: next.type, 
                isCorrupted: next.isCorrupted 
            });

            if (next.type === "DATA" && next.fromMe) {
                unackedData[next.seq] = { sentTime: simTime, attempts: 0, id: next.id };
            }
        }
    }

    // Movimento dos Pacotes
    for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        
        // Se estiver no buffer, ignora física de movimento
        if (p.isBuffered) continue;

        if (p.fromMe) {
            p.x += PACKET_SPEED * dt / 16;
            if (p.x >= 96) handleArrival(p, i); 
        } else {
            p.x -= PACKET_SPEED * dt / 16;
            if (p.x <= 4) handleArrival(p, i);  
        }

        if (p.el) p.el.style.left = p.x + "%";
    }

    // Atualização de Estado de UI (Botão)
    if (isBursting && spawnQueue.length === 0) {
        isBursting = false;
        updateFireButtonState();
    }

    checkRetransmissions();
    updateFireButtonState();
}

// Cria elementos visuais para pacotes do modo caos
function createVisualPacket(data) {
    const el = document.createElement("div");
    el.className = `packet ${data.type}`;
    if (data.ownerId !== myId) el.classList.add("peer"); 
    if (data.isCorrupted) el.classList.add("corrupted");
    
    el.innerText = data.type === "ACK" ? "ACK" : data.seq;
    el.style.transition = "none"; 
    
    chaosPacketLayer.appendChild(el);
    packets.push({ ...data, el: el });
}

// LABORATÓRIO DO CAOS - LÓGICA DO PROTOCOLO 

// Processa a chegada de pacotes: Validação, Buffer, Descarte e ACKs
function handleArrival(p, index) {
    if (packets.includes(p)) packets.splice(index, 1);
    
    // Se saiu de mim, apenas remove visualmente
    if (p.fromMe) { if(p.el) p.el.remove(); return; }

    // Trata ACK (cumulativo): o número do ACK é o próximo SEQ que o receptor espera,
    // então ele confirma todos os segmentos com SEQ menor que esse número
    if (p.type === "ACK") {
        if(p.el) p.el.remove();
        const confirmados = Object.keys(unackedData).map(Number).filter(s => s < p.seq);
        if (confirmados.length > 0) {
            confirmados.forEach(s => delete unackedData[s]);
            logChaos(`TX: ACK ${p.seq} recebido (confirma até o SEQ ${p.seq - 100}).`, "ack");
            updateFireButtonState();
        } else if (Object.keys(unackedData).length > 0) {
            logChaos(`TX: ACK ${p.seq} duplicado: o receptor ainda espera o SEQ ${p.seq}.`, "warn");
        }
        return;
    }

    // Trata Corrupção: o segmento é descartado sem ACK; o remetente só percebe pelo timeout
    if (p.isCorrupted) {
        if(p.el) p.el.remove();
        logChaos(`RX: SEQ ${p.seq} CORROMPIDO! Descartando.`, "error");
        triggerNodeFlash(true, true); 
        return; 
    }

    // Trata Duplicidade: segmento já entregue; repete o ACK do próximo esperado
    if (receivedLog.has(p.seq)) {
        if(p.el) p.el.remove();
        logChaos(`RX: SEQ ${p.seq} duplicado. Reenviando ACK ${nextExpectedSeq}.`, "warn");
        sendAck(nextExpectedSeq); 
        return;
    }

    // CASO A: Pacote Esperado
    if (p.seq === nextExpectedSeq) {
        processValidPacket(p);
        
        // Entrega também o que estava no buffer e agora ficou em sequência
        while (receiverBuffer[nextExpectedSeq]) {
            const bufferedPkt = receiverBuffer[nextExpectedSeq];
            delete receiverBuffer[nextExpectedSeq];
            
            logChaos(`BUFFER: Retirando SEQ ${bufferedPkt.seq}.`, "recv");
            processValidPacket(bufferedPkt);
        }
        
        syncBufferWithRemote();
        // Um único ACK cumulativo confirma o segmento e tudo o que saiu do buffer
        sendAck(nextExpectedSeq);

    } 
    // CASO B: Pacote do Futuro (Bufferizar)
    else if (p.seq > nextExpectedSeq) {
        logChaos(`RX: SEQ ${p.seq} fora de ordem. Bufferizando e repetindo ACK ${nextExpectedSeq}.`, "warn");
        
        receiverBuffer[p.seq] = p;
        p.isBuffered = true; // Trava a física
        
        // Remove do fio imediatamente
        if (p.el) {
            p.el.remove();
            p.el = null; 
        }
        
        renderBufferLocal();
        syncBufferWithRemote();
        
        // ACK duplicado: avisa ao remetente que ainda falta o SEQ esperado
        sendAck(nextExpectedSeq); 
    } 
    // CASO C: Pacote Atrasado/Inútil
    else {
        if(p.el) p.el.remove();
        sendAck(nextExpectedSeq);
    }
}

// Processa pacote válido e avança o próximo SEQ esperado (cada segmento carrega 100 bytes)
function processValidPacket(p) {
    if(p.el) p.el.remove(); 
    logChaos(`RX: SEQ ${p.seq} Processado.`, "recv");
    receivedLog.add(p.seq);
    triggerNodeFlash(true, false);
    nextExpectedSeq += 100; 
}

// Temporizador único de retransmissão, como no TCP: só o segmento mais antigo sem confirmação
// é reenviado quando o tempo esgota; os demais aguardam o ACK cumulativo
function checkRetransmissions() {
    const pendentes = Object.keys(unackedData).map(Number).sort((a, b) => a - b);
    if (pendentes.length === 0) return;
    const seq = pendentes[0];
    const entry = unackedData[seq];
    if (simTime - entry.sentTime <= TIMEOUT_DURATION) return;

    if (entry.attempts >= 3) {
        logChaos(`TX: Falha no SEQ ${seq} após 3 retransmissões. Envio interrompido.`, "error");
        unackedData = {};
        updateFireButtonState();
        return;
    }
    logChaos(`TX: Timeout ${seq}. Retransmitindo...`, "warn");
    const retryPkt = {
        type: "DATA", seq: seq, fromMe: true, ownerId: myId, x: 0, isCorrupted: false,
        id: "retry_" + Math.random().toString(36).substr(2, 9)
    };
    createVisualPacket(retryPkt);
    notifyRemote("CHAOS_SPAWN", retryPkt);
    entry.attempts++;
    // Reinicia o temporizador de todos os pendentes
    pendentes.forEach(s => { unackedData[s].sentTime = simTime; });
}

// Cria e envia ACK
function sendAck(seq) {
    const ackId = "ack_" + Math.random().toString(36).substr(2, 9);
    const pkt = { id: ackId, type: "ACK", seq: seq, fromMe: true, ownerId: myId, x: 0, isCorrupted: false };
    createVisualPacket(pkt);
    notifyRemote("CHAOS_SPAWN", pkt);
}

// Inicia rajada de pacotes
function dispararRajada() {
    if(isPaused || isBursting || Object.keys(unackedData).length > 0) return;
    isBursting = true;
    updateFireButtonState();
    logChaos(`TX: Rajada de ${burstCount} iniciada.`, "system");
    for (let i = 0; i < burstCount; i++) {
        spawnQueue.push({ type: "DATA", seq: myNextSeq, fromMe: true, ownerId: myId, x: 0, isCorrupted: false, spawnAfter: simTime });
        myNextSeq += 100;
    }
}

// LABORATÓRIO DO CAOS - BUFFER VISUAL

// Helper para ordenação
function sortSeqs(keys) {
    return keys.map(Number).sort((a, b) => a - b);
}

// Renderiza buffer local (Esquerda)
function renderBufferLocal() {
    const nodes = document.querySelectorAll(".node-icon");
    const myNode = nodes[0];
    const seqs = sortSeqs(Object.keys(receiverBuffer)); 
    
    const oldBuf = myNode.querySelector('.chaos-buffer-zone');
    if(oldBuf) oldBuf.remove();

    if(seqs.length > 0) {
        const buf = document.createElement("div");
        buf.className = "chaos-buffer-zone left visible";
        
        seqs.forEach(seq => {
            const pkt = document.createElement("div");
            pkt.className = "packet buffered";
            pkt.innerText = seq;
            buf.appendChild(pkt);
        });
        myNode.appendChild(buf);
    }
}

// Renderiza buffer remoto (Direita)
function renderBufferRemote(seqsRaw) {
    const nodes = document.querySelectorAll(".node-icon");
    const peerNode = nodes[1];
    const seqs = sortSeqs(seqsRaw || []);

    const oldBuf = peerNode.querySelector('.chaos-buffer-zone');
    if(oldBuf) oldBuf.remove();

    if(seqs.length > 0) {
        const buf = document.createElement("div");
        buf.className = "chaos-buffer-zone right visible";
        
        seqs.forEach(seq => {
            const pkt = document.createElement("div");
            pkt.className = "packet buffered peer"; 
            pkt.innerText = seq;
            buf.appendChild(pkt);
        });
        peerNode.appendChild(buf);
    }
}

// Sincroniza buffer com parceiro
function syncBufferWithRemote() {
    const seqs = sortSeqs(Object.keys(receiverBuffer));
    renderBufferLocal(); 
    notifyRemote("CHAOS_BUFFER_SYNC", { seqs: seqs });
}

// LABORATÓRIO DO CAOS - PAUSA E EDIÇÃO

// Solicita pausa
function requestPauseToggle() {
    if (isPaused && pausedBy !== myId) return;
    const novoEstado = !isPaused;
    if(ws && ws.readyState===1) ws.send(JSON.stringify({ type: "CHAOS_PAUSE", is_paused: novoEstado, paused_by: myId }));
    aplicarPausa(novoEstado, myId);
}

// Aplica estado de pausa na UI
function aplicarPausa(estado, quemPausou) {
    isPaused = estado;
    pausedBy = quemPausou;
    updateFireButtonState();
    chaosEditorArea.classList.remove("blocked");
    if (isPaused) {
        btnPauseToggle.innerHTML = (pausedBy === myId) ? `${ICONES.play} CONTINUAR` : `${ICONES.lock} PARCEIRO EDITANDO`;
        btnPauseToggle.style.backgroundColor = (pausedBy === myId) ? "var(--cor-verde)" : "var(--cor-texto-apagado)";
        btnPauseToggle.disabled = (pausedBy !== myId);
        chaosEditorArea.classList.remove("hidden");
        if(pausedBy !== myId && pausedBy !== null) chaosEditorArea.classList.add("blocked");
        else renderEditor(); 
    } else {
        btnPauseToggle.innerHTML = `${ICONES.pause} PAUSAR TUDO`;
        btnPauseToggle.style.backgroundColor = "var(--cor-vermelho)";
        btnPauseToggle.disabled = false;
        chaosEditorArea.classList.add("hidden");
        startChaosEngine();
    }
}

// Renderiza lista de edição
function renderEditor() {
    activePacketList.innerHTML = "";
    const dataPackets = packets.filter(p => p.type === "DATA");
    if(dataPackets.length === 0) { activePacketList.innerHTML = '<div class="empty-msg">Nenhum pacote.</div>'; return; }
    dataPackets.forEach((p) => {
        const index = packets.indexOf(p);
        const card = document.createElement("div");
        const isMine = (p.ownerId === myId);
        card.className = isMine ? "packet-card" : "packet-card is-peer";
        let btns = "";
        if(isMine) {
            btns = `
            <button class="btn-icon" onclick="editPacket('swap', ${index}, -1)" title="Trás">${ICONES.up}</button>
            <button class="btn-icon" onclick="editPacket('swap', ${index}, 1)" title="Frente">${ICONES.down}</button>
            <button class="btn-icon btn-corrupt" onclick="editPacket('corrupt', ${index})" title="Corromper">${ICONES.zap}</button>
            <button class="btn-icon" onclick="editPacket('dup', ${index})" title="Duplicar">${ICONES.copy}</button>
            <button class="btn-icon" onclick="editPacket('del', ${index})" title="Excluir">${ICONES.trash}</button>`;
        } else { btns = `<span title='Somente o dono pode editar'>${ICONES.lock}</span>`; }
        card.innerHTML = `<div class="packet-info">SEQ ${p.seq}</div><div class="packet-actions">${btns}</div>`;
        activePacketList.appendChild(card);
    });
}

// Aplica edição local
function editPacket(action, idx, param) {
    if (!packets[idx] || packets[idx].ownerId !== myId) return;
    const p = packets[idx];
    if(!p.id) p.id = "pkt_" + Math.random().toString(36).substr(2, 9); 
    if (action === 'del') { p.el.remove(); packets.splice(idx, 1); }
    else if (action === 'corrupt') { p.isCorrupted = !p.isCorrupted; p.el.classList.toggle('corrupted'); }
    else if (action === 'dup') { createVisualPacket({...p, id: "pkt_" + Math.random().toString(36).substr(2, 9), el: null, x: p.x - 5}); }
    else if (action === 'swap') {
        const ti = idx + param;
        if(packets[ti] && packets[ti].type === "DATA") {
            const tempX = p.x; p.x = packets[ti].x; packets[ti].x = tempX;
            p.el.style.left = p.x + "%"; packets[ti].el.style.left = packets[ti].x + "%";
            packets[idx] = packets[ti]; packets[ti] = p;
        }
    }
    notifyRemote("CHAOS_EDIT", { action, id: p.id, idx1: idx, idx2: idx + param });
    renderEditor();
}

// Aplica edição remota
function aplicarEdicaoRemota(data) {
    let idx = packets.findIndex(p => p.id === data.id);
    if (idx === -1 && data.action !== 'swap') { if (packets[data.idx1]) idx = data.idx1; else return; }
    const p = packets[idx];
    if (data.action === 'corrupt') { p.isCorrupted = !p.isCorrupted; p.el.classList.toggle('corrupted'); }
    else if (data.action === 'del') { p.el.remove(); packets.splice(idx, 1); }
    else if (data.action === 'dup') { createVisualPacket({...p, id: "pkt_" + Math.random().toString(36).substr(2, 9), el: null, x: p.x - 5}); }
    else if (data.action === 'swap') {
        const idxA = data.idx1; const idxB = data.idx2;
        if(packets[idxA] && packets[idxB]) {
             const pktA = packets[idxA]; const pktB = packets[idxB];
             const tempX = pktA.x; pktA.x = pktB.x; pktB.x = tempX;
             pktA.el.style.left = pktA.x + "%"; pktB.el.style.left = pktB.x + "%";
             packets[idxA] = pktB; packets[idxB] = pktA;
        }
    }
    if(isPaused) renderEditor();
}

// UTILITÁRIOS DE INTERFACE E LOGS

// Flash visual no nó
function triggerNodeFlash(isReverse, isCorrupted) {
    const idx = isReverse ? 0 : 1; const node = chaosNodes[idx];
    if(node) {
        node.style.boxShadow = isCorrupted ? "0 0 20px var(--cor-vermelho)" : "0 0 20px var(--cor-verde)";
        setTimeout(() => node.style.boxShadow = "none", 200);
    }
}

// Atualiza estado do botão de disparo
function updateFireButtonState() {
    let btn = document.getElementById("btn-fire-burst");
    if(!btn) btn = document.getElementById("btn-fire");
    
    if(!btn) return;

    const pendingCount = Object.keys(unackedData).length;
    if (isPaused) { btn.disabled = true; btn.innerText = "PAUSADO"; btn.style.cursor = "not-allowed"; } 
    else if (pendingCount > 0) { btn.disabled = true; btn.innerText = `AGUARDANDO ACKs (${pendingCount})`; btn.style.cursor = "wait"; } 
    else if (isBursting) { btn.disabled = true; btn.innerText = "ENVIANDO..."; btn.style.cursor = "progress"; } 
    else { btn.disabled = false; btn.innerText = "DISPARAR"; btn.style.cursor = "pointer"; }
}

// Seleciona quantidade de pacotes
function mudarQtdRajada(n, btn) {
    burstCount = n;
    document.querySelectorAll(".btn-opt").forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
}

// Log do sistema
function logChaos(text, type="system") {
    const d = document.createElement("div");
    d.className = `log-entry ${type}`;
    const time = (typeof simTime !== 'undefined') ? Math.floor(simTime/1000) : 0;
    d.innerText = `[${time}s] ${text}`;

    const container = document.getElementById("chaos-log-container");
    if(container) {
        container.appendChild(d);
        container.scrollTop = container.scrollHeight;
    }
}

// INICIALIZAÇÃO

// Binding de eventos DOM
document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("btn-fire-burst") || document.getElementById("btn-fire");
    if(btn) {
        btn.onclick = (e) => { e.preventDefault(); dispararRajada(); };
    }
});
window.dispararRajada = dispararRajada;

// Inicia conexão WebSocket
conectarWS();