// UTILITÁRIOS COMPARTILHADOS POR TODOS OS MÓDULOS

function gerarId(prefixo) {
    return `${prefixo}_${Math.random().toString(36).slice(2, 11)}`;
}

function sortearInteiro(minimo, maximo) {
    return Math.floor(Math.random() * (maximo - minimo + 1)) + minimo;
}

// Porta na faixa de portas dinâmicas (49152–65535), como faz o sistema operacional
function sortearPortaDinamica() {
    return sortearInteiro(49152, 65535);
}

// Tamanho da carga útil em BYTES (UTF-8), não em caracteres: "ação" = 4 caracteres, 6 bytes
function tamanhoEmBytes(texto) {
    return texto ? new TextEncoder().encode(texto).length : 0;
}

function ordenarNumeros(lista) {
    return lista.map(Number).sort((a, b) => a - b);
}

// ÍCONES SVG (no lugar de emojis, que aparecem diferentes em cada sistema operacional)
const desenharIcone = (corpo) => `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true">${corpo}</svg>`;

const ICONES = {
    continuar: desenharIcone('<polygon points="6 4 20 12 6 20 6 4"/>'),
    pausar: desenharIcone('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'),
    cadeado: desenharIcone('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    paraTras: desenharIcone('<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>'),
    paraFrente: desenharIcone('<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>'),
    corromper: desenharIcone('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
    duplicar: desenharIcone('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    excluir: desenharIcone('<polyline points="3 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M9 6V4h6v2"/>'),
    sol: desenharIcone('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    lua: desenharIcone('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>')
};
