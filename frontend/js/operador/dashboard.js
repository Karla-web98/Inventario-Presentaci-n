"use strict";
import {
    obtenerResumenOperador,
    verificarContenedor
} from "../api/contenedores.js";
import { procesarOCR } from "./registro/ocr.js";
import {
    obtenerDatosFormulario,
    validarDatosContenedor
} from "./registro/validacion.js";
import {
    agregarFotografias,
    obtenerFotografias,
    validarEvidencias,
    limpiarEvidencias,
    agregarFotografiaSello,
    obtenerFotografiaSello,
    validarFotografiaSello,
    actualizarRequisitoSello
} from "./registro/evidencias.js";
import {
    mostrarConfirmacion,
    guardarRegistro
} from "./registro/confirmacion.js";
import {
    renderizarHistorial,
    renderizarRecientes,
    inicializarHistorial
} from "./historial.js";
import {
    cargarSpots,
    inicializarSpots,
    cargarCatalogoSpots,
    actualizarSelectorRegistro
} from "./spots.js";

const $ = selector => document.querySelector(selector);

let pasoActual = 1;
let temporizadorDuplicado = null;
let solicitudDuplicado = 0;
function mostrarMensaje(elemento, mensaje, tipo = "error") {
    elemento.textContent = mensaje;
    elemento.className = `message ${tipo}`;
}

async function cambiarVista(vista) {
    const vistas = {
        dashboard: {
            elemento: "#dashboardView",
            titulo: "Panel del operador"
        },
        registro: {
            elemento: "#registroView",
            titulo: "Registrar contenedor"
        },
        historial: {
            elemento: "#historialView",
            titulo: "Historial de registros"
        },
        spots: {
            elemento: "#spotsView",
            titulo: "Control de Spots"
        }
    };

    if (!vistas[vista]) return;

    document.querySelectorAll(".view-section").forEach(seccion => {
        seccion.classList.add("hidden");
    });

    $(vistas[vista].elemento).classList.remove("hidden");
    $("#pageTitle").textContent = vistas[vista].titulo;

    document.querySelectorAll(".nav-link").forEach(boton => {
        boton.classList.toggle(
            "active",
            boton.dataset.view === vista
        );
    });

    try {
        if (vista === "dashboard") {
            await actualizarDashboard();
        }

        if (vista === "historial") {
        await renderizarHistorial(false);
        }
        if (vista === "spots") await cargarSpots();
    } catch (error) {
        console.error("Error al cambiar de vista:", error);
        window.alert(error.message || "No fue posible cargar los registros.");
    }
}

function cambiarPaso(numero) {
    pasoActual = numero;

    [1, 2, 3].forEach(paso => {
        $(`#step${paso}`).classList.toggle("hidden", paso !== numero);

        const indicador = $(`[data-step-indicator="${paso}"]`);
        indicador.classList.toggle("active", paso === numero);
        indicador.classList.toggle("completed", paso < numero);
    });
}

async function actualizarDashboard() {
    const resumen = await obtenerResumenOperador();

    $("#totalContainers").textContent =
        resumen.totalContenedores ?? 0;

    $("#totalPhotos").textContent =
        resumen.totalFotografias ?? 0;

    const ultimo = resumen.ultimoRegistro;

    $("#lastRegistration").textContent = ultimo
        ? `${ultimo.fecha || ""} ${ultimo.hora || ""}`.trim()
        : "Sin registros";

    await renderizarRecientes(resumen.registrosRecientes || []);
}

function limpiarFormulario() {
    $("#ocrForm").reset();

    $("#containerNumber").value = "";
    $("#carrier").value = "";
    $("#containerStatus").value = "";
    actualizarRequisitoSello("");

    $("#yard").value = "";
    $("#yard").dispatchEvent(new Event("change"));

    $("#spot").value = "";
    $("#confirmSpotEmpty").checked = false;
    $("#confirmSpotEmpty").required = false;
    $("#confirmSpotEmptyGroup").classList.add("hidden");
    $("#observations").value = "";

    $("#ocrMessage").textContent = "";
    $("#ocrMessage").className = "message hidden";

    $("#scanButton").disabled = false;
    $("#scanButton").textContent = "Escanear con OCR";

    limpiarEvidencias();
    cambiarPaso(1);
}


function inicializarPatioUbicacion() {
    const patio = $("#yard");
    const ubicacion = $("#location");
    const spot = $("#spot");
    const confirmacion = $("#confirmSpotEmpty");
    const grupoConfirmacion = $("#confirmSpotEmptyGroup");

    const ubicacionesPorPatio = {
        "T-REX": ["Zona A", "Zona B", "Zona C", "Zona D"],
        "FÓSIL": ["Fila 1", "Fila 2", "Fila 3", "Fila 4"]
    };

    function actualizarSpots() {
        actualizarSelectorRegistro(patio.value, ubicacion.value);
        confirmacion.checked = false;
        grupoConfirmacion.classList.add("hidden");
        confirmacion.required = false;
    }

    patio.addEventListener("change", () => {
        const opciones = ubicacionesPorPatio[patio.value] || [];

        ubicacion.innerHTML = "";

        const opcionInicial = document.createElement("option");
        opcionInicial.value = "";
        opcionInicial.textContent = opciones.length
            ? "Selecciona una ubicación"
            : "Primero selecciona un patio";

        ubicacion.appendChild(opcionInicial);

        opciones.forEach(nombre => {
            const opcion = document.createElement("option");
            opcion.value = nombre;
            opcion.textContent = nombre;
            ubicacion.appendChild(opcion);
        });

        ubicacion.disabled = opciones.length === 0;
        actualizarSpots();
    });

    ubicacion.addEventListener("change", actualizarSpots);

    spot.addEventListener("change", () => {
        const opcion = spot.selectedOptions[0];
        const requiereConfirmacion =
            opcion?.dataset.estado === "Sin revisar";

        grupoConfirmacion.classList.toggle(
            "hidden",
            !requiereConfirmacion
        );

        confirmacion.required = requiereConfirmacion;

        if (!requiereConfirmacion) {
            confirmacion.checked = false;
        }
    });

    patio.value = "";
    patio.dispatchEvent(new Event("change"));
}


function inicializarNavegacion() {
    document.querySelectorAll("[data-view]").forEach(boton => {
        boton.addEventListener("click", () => {
            void cambiarVista(boton.dataset.view);
        });
    });

    document.querySelectorAll("[data-go]").forEach(boton => {
        boton.addEventListener("click", () => {
            void cambiarVista(boton.dataset.go);
        });
    });
}

function inicializarOCR() {
    $("#ocrForm").addEventListener("submit", async event => {
        event.preventDefault();

        const archivo = $("#scanImage").files[0];
        const modo = $("#scanMode").value;
        const boton = $("#scanButton");
        const mensaje = $("#ocrMessage");

        if (!archivo) {
            mostrarMensaje(mensaje, "Selecciona una fotografía primero.");
            return;
        }

        boton.disabled = true;
        boton.textContent = "Procesando...";
        mensaje.className = "message info";
        mensaje.textContent =
            "Analizando fotografía. Esto puede tardar unos segundos.";

        try {
            const resultado = await procesarOCR(archivo, modo);

            if (!resultado.encontrado) {
                mostrarMensaje(
                    mensaje,
                    resultado.mensaje ||
                    "No se encontró un identificador. Intenta otra fotografía."
                );
                return;
            }

            $("#containerNumber").value = resultado.valor || "";
            $("#containerNumber").dispatchEvent(
                new Event("input", { bubbles: true })
            );

            const confianza = resultado.confianza !== undefined
                ? `${resultado.confianza}%`
                : "No disponible";

            const revision = resultado.requiere_revision
                ? " Revisa el número antes de continuar."
                : "";

            mostrarMensaje(
                mensaje,
                `Identificador detectado: ${resultado.valor}. Confianza: ${confianza}.${revision}`,
                "success"
            );
        } catch (error) {
            mostrarMensaje(mensaje, error.message);
        } finally {
            boton.disabled = false;
            boton.textContent = "Escanear con OCR";
        }
    });
}


function inicializarValidacionDuplicados() {
    const campoNumero = $("#containerNumber");
    const campoCarrier = $("#carrier");
    const mensaje = $("#duplicateMessage");

    const programarVerificacion = () => {
        clearTimeout(temporizadorDuplicado);
        solicitudDuplicado++;

        mensaje.textContent = "";
        mensaje.className = "message hidden";

        const numero = campoNumero.value.trim().toUpperCase();
        const carrier = campoCarrier.value.trim().toUpperCase();

        if (
            !/^[A-Z0-9]{4,20}$/.test(numero) ||
            !carrier
        ) {
            return;
        }

        const solicitudActual = solicitudDuplicado;

        temporizadorDuplicado = setTimeout(async () => {
            try {
                const duplicado = await verificarContenedor(
                    numero,
                    carrier
                );

                if (solicitudActual !== solicitudDuplicado) return;

                if (
                    campoNumero.value.trim().toUpperCase() !== numero ||
                    campoCarrier.value.trim().toUpperCase() !== carrier
                ) return;

                if (duplicado) {
                    mostrarMensaje(
                        mensaje,
                        "Contenedor duplicado. Ya existe ese número con el mismo Carrier."
                    );
                }

            } catch (error) {
                console.error(
                    "Error al comprobar duplicados:",
                    error
                );
            }
        }, 350);
    };

    campoNumero.addEventListener("input", programarVerificacion);
    campoCarrier.addEventListener("change", programarVerificacion);
}


function inicializarPasoUno() {
    $("#toEvidence").addEventListener("click", async () => {
        const datos = obtenerDatosFormulario();
        const validacion = validarDatosContenedor(datos);

        if (!validacion.valido) {
            const mensaje = $("#ocrMessage");
            mostrarMensaje(mensaje, validacion.errores.join(" "));
            mensaje.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
            return;
        }

        clearTimeout(temporizadorDuplicado);
        solicitudDuplicado++;

        try {
            const duplicado = await verificarContenedor(
                datos.numero,
                datos.carrier
            );

            if (duplicado) {
                mostrarMensaje(
                    $("#duplicateMessage"),
                    "Contenedor duplicado. Ya existe ese número con el mismo Carrier."
                );
                return;
            }

            $("#duplicateMessage").textContent = "";
            $("#duplicateMessage").className = "message hidden";

            cambiarPaso(2);

        } catch (error) {
            mostrarMensaje(
                $("#duplicateMessage"),
                "No fue posible verificar el número y el Carrier. Intenta nuevamente."
            );

            console.error("Error al verificar contenedor:", error);
        }
    });
}

function inicializarPasoDos() {
 let procesandoFotografias = false;
 const botonContinuar = $("#toConfirmation");
 const entradaGeneral = $("#evidenceInput");
 const entradaSello = $("#sealEvidenceInput");

 async function procesarCargaFotografica(trabajo, mensajeError) {
 if (procesandoFotografias) return;

 procesandoFotografias = true;

 botonContinuar.disabled = true;
 botonContinuar.textContent = "Procesando fotografías...";
 entradaGeneral.disabled = true;
 entradaSello.disabled = true;

  try {
  await trabajo();
  } catch (error) {
 mostrarMensaje(mensajeError, error.message);
 } finally {
 procesandoFotografias = false;

 botonContinuar.disabled = false;
 botonContinuar.textContent = "Continuar a confirmación →";

 entradaGeneral.disabled = false;
 entradaSello.disabled = false;
 }
 }

 $("#containerStatus").addEventListener("change", event => {
 actualizarRequisitoSello(event.target.value);
 });

 entradaGeneral.addEventListener("change", async event => {
 const archivos = event.target.files;

await procesarCargaFotografica(
() => agregarFotografias(archivos),
$("#evidenceMessage")
 );

 event.target.value = "";
 });
 entradaSello.addEventListener("change", async event => {

    const archivo = event.target.files[0];
 await procesarCargaFotografica(
 () => agregarFotografiaSello(archivo),
 $("#sealEvidenceMessage")
 );
 event.target.value = "";
 });

 $("#backToData").addEventListener("click", () => cambiarPaso(1));

 botonContinuar.addEventListener("click", () => {
 if (procesandoFotografias) return;

const datos = obtenerDatosFormulario();

 if (!validarEvidencias()) {
 mostrarMensaje(
 $("#evidenceMessage"),
 "Debes agregar al menos una fotografía general para continuar."
 );
 return;
 }

 if (!validarFotografiaSello(datos.estado)) {
 const mensaje = $("#sealEvidenceMessage");

mostrarMensaje(
mensaje,
"Debes agregar la fotografía del sello para el status seleccionado."
 );
 mensaje.scrollIntoView({
 behavior: "smooth",
 block: "center"
 });
 return;
 }
 mostrarConfirmacion(
 datos,
 obtenerFotografias(),
 obtenerFotografiaSello()
  );
  cambiarPaso(3);
  });
}

function inicializarPasoTres() {
    $("#backToEvidence").addEventListener("click", () => cambiarPaso(2));


$("#saveRegistration").addEventListener("click", async () => {
    const boton = $("#saveRegistration");
    const mensaje = $("#confirmationMessage");

    if (boton.disabled) return;

    const datos = obtenerDatosFormulario();
    const fotografias = obtenerFotografias();
    const fotografiaSello = obtenerFotografiaSello();

    const validacion = validarDatosContenedor(datos);
    const evidenciasValidas = validarEvidencias();
    const selloValido = validarFotografiaSello(datos.estado);

    const errores = [...validacion.errores];

    if (!evidenciasValidas) {
        errores.push("Agrega al menos una fotografía general.");
    }

    if (!selloValido) {
        errores.push(
            "Agrega la fotografía del sello para el status seleccionado."
        );
    }

    if (errores.length > 0) {
        mostrarMensaje(mensaje, errores.join(" "));
        return;
    }

    boton.disabled = true;
    boton.textContent = "Guardando...";

    try {
        await guardarRegistro(
            datos,
            fotografias,
            fotografiaSello
        );

        mostrarMensaje(
            mensaje,
            "¡Registro guardado correctamente!",
            "success"
        );

        window.alert("El contenedor se registró correctamente.");

        cargarCatalogoSpots().catch(error => {
            console.error("No se pudo actualizar el catálogo de Spots:", error);
        });
        limpiarFormulario();

        await actualizarDashboard();

        await cambiarVista("historial");

    } catch (error) {
        console.error("Error durante el registro:", error);
        mostrarMensaje(mensaje, error.message);

    } finally {
        // Siempre liberar el botón, haya éxito o error.
        boton.disabled = false;
        boton.textContent = "Confirmar y guardar";
    }
});

}

function inicializarDatosOperador() {
    const nombre = "Operador";

    $("#operatorName").textContent = nombre;
    $("#welcomeName").textContent = nombre;

    const fecha = new Date();

    $("#currentDate").textContent = fecha.toLocaleDateString("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });

    $("#operationDate").textContent = fecha.toLocaleDateString("es-MX");
    $("#operatorShift").textContent = "Matutino";
    $("#shiftManager").textContent = "Por asignar";
}

async function iniciarAplicacion() {
    inicializarDatosOperador();
    inicializarNavegacion();
    inicializarPatioUbicacion();
    await cargarCatalogoSpots();
    inicializarOCR();
    inicializarValidacionDuplicados();
    inicializarPasoUno();
    inicializarPasoDos();
    actualizarRequisitoSello($("#containerStatus").value);
    inicializarPasoTres();
    inicializarHistorial();
    inicializarSpots();

    await cambiarVista("dashboard");
}

document.addEventListener("DOMContentLoaded", () => {
    iniciarAplicacion().catch(error => {
        console.error("Error al iniciar la aplicación:", error);
        window.alert(
            error.message || "No fue posible cargar el inventario del servidor."
        );
    });
});