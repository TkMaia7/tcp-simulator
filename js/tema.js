// TEMA: o escuro é o padrão; a escolha fica salva no navegador de cada aluno.
// O <head> do index.html aplica o tema salvo antes de desenhar a página, para não piscar.

const CHAVE_TEMA = "tcp-simulator-tema";

function temaAtual() {
    return document.documentElement.dataset.tema === "claro" ? "claro" : "escuro";
}

function aplicarTema(tema) {
    if (tema === "claro") document.documentElement.dataset.tema = "claro";
    else delete document.documentElement.dataset.tema;

    // O botão mostra o tema para o qual ele leva
    const botao = document.getElementById("botao-tema");
    const proximoTema = (tema === "claro") ? "escuro" : "claro";
    botao.innerHTML = (proximoTema === "claro") ? ICONES.sol : ICONES.lua;
    botao.title = `Mudar para o tema ${proximoTema}`;
    botao.setAttribute("aria-label", botao.title);
}

function alternarTema() {
    const novoTema = (temaAtual() === "claro") ? "escuro" : "claro";
    aplicarTema(novoTema);
    try { localStorage.setItem(CHAVE_TEMA, novoTema); } catch (e) { /* navegação privada pode bloquear o armazenamento */ }
}
