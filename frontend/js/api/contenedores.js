"use strict";
const API_URL = "/api/contenedores";

async function procesarRespuesta(response) {
    let resultado;
    try {
        resultado = await response.json();
    } catch {
        throw new Error("El servidor devolvió una respuesta no válida.");
    }

    if (!response.ok || resultado.ok === false) {
        throw new Error(
            resultado.error ||
            resultado.mensaje ||
            "Ocurrió un error al comunicarse con el servidor."
        );
    }
    return resultado;
}

export async function listarContenedores() {
    const response = await fetch(API_URL);
    const resultado = await procesarRespuesta(response);

    return resultado.registros || [];
}

export async function obtenerResumenOperador() {
    const response = await fetch(`${API_URL}/resumen-operador`);
    return await procesarRespuesta(response);
}

export async function buscarContenedor(id) {
    const registros = await listarContenedores();

    return registros.find(registro => registro.id === id) || null;
}

export async function registrarContenedor(datos) {
    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(datos)
    });
    const resultado = await procesarRespuesta(response);
    return resultado.registro;
}

export async function editarContenedor(id, datos) {
    const response = await fetch(
        `${API_URL}/${encodeURIComponent(id)}`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(datos)
        }
    );

    const resultado = await procesarRespuesta(response);

    return resultado.registro;
}

export async function eliminarContenedor(
    id,
    perfilActor = "Administrador",
    actorNombre = "Administrador"
) {
    const response = await fetch(
        `${API_URL}/${encodeURIComponent(id)}`,
        {
            method: "DELETE",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                perfilActor,
                actorNombre
            })
        }
    );

    return await procesarRespuesta(response);
}

export async function verificarContenedor(numero, carrier) {
    const numeroNormalizado = String(numero || "")
        .trim()
        .toUpperCase();

    const carrierNormalizado = String(carrier || "")
        .trim()
        .toUpperCase();

    const parametros = new URLSearchParams({
        carrier: carrierNormalizado
    });

    const response = await fetch(
        `${API_URL}/verificar/${encodeURIComponent(numeroNormalizado)}?${parametros}`
    );

    const resultado = await procesarRespuesta(response);

    return resultado.existe;
}