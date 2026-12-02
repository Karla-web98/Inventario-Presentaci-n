import uuid

from flask import Blueprint, jsonify, request

from backend.database import db
from backend.models import (
    SpotInventario,
    MovimientoSpot,
    Contenedor,
    ahora_utc
)

spots_bp = Blueprint("spots", __name__)


def serializar_spot(spot):
    return {
        "id": spot.id,
        "patio": spot.patio,
        "area": spot.area,
        "numero": spot.numero,
        "numero_visual": str(spot.numero).zfill(3),
        "estado": spot.estado,
        "contenedor_id": spot.contenedor_id,
        "ultima_revision": (
            spot.ultima_revision.isoformat()
            if spot.ultima_revision else None
        ),
        "revisado_por": spot.revisado_por
    }
@spots_bp.route("/api/spots", methods=["GET"])
def listar_spots():
    try:
        spots = (
            SpotInventario.query
            .order_by(
                SpotInventario.patio,
                SpotInventario.area,
                SpotInventario.numero
            )
            .all()
        )

        resumen = {
            "total": len(spots),
            "ocupados": sum(
                1 for spot in spots if spot.estado == "Ocupado"
            ),
            "disponibles": sum(
                1 for spot in spots if spot.estado == "Disponible"
            ),
            "sin_revisar": sum(
                1 for spot in spots if spot.estado == "Sin revisar"
            )
        }

        return jsonify({
            "ok": True,
            "resumen": resumen,
            "registros": [
                serializar_spot(spot)
                for spot in spots
            ]
        })

    except Exception as error:
        print(
            f"Error al consultar Spots: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible consultar los Spots."
        }), 500
@spots_bp.route(
    "/api/spots/<string:spot_id>/disponible",
    methods=["PUT"]
)
def marcar_spot_disponible(spot_id):
    try:
        spot = SpotInventario.query.filter_by(id=spot_id).first()

        if not spot:
            return jsonify({
                "ok": False,
                "error": "El Spot no existe."
            }), 404

        if spot.estado != "Ocupado" or not spot.contenedor_id:
            return jsonify({
                "ok": False,
                "error": "El Spot no está ocupado."
            }), 409

        contenedor = Contenedor.query.filter_by(
            id=spot.contenedor_id
        ).first()

        if not contenedor:
            return jsonify({
                "ok": False,
                "error": "No se encontró el contenedor asignado."
            }), 409

        datos = request.get_json(silent=True) or {}
        observaciones = datos.get("observaciones")

        movimiento = MovimientoSpot(
            id=str(uuid.uuid4()),
            contenedor_id=contenedor.id,
            numero_contenedor=contenedor.numero,
            carrier=contenedor.carrier,
            tipo_movimiento="Cajón disponible",
            patio_anterior=spot.patio,
            area_anterior=spot.area,
            spot_anterior=spot.numero,
            estado_anterior="Ocupado",
            estado_nuevo="Disponible",
            observaciones=observaciones,
            actor_nombre=None,
            actor_perfil=None,
            fecha_hora=ahora_utc()
        )

        # Liberar el Spot después de confirmar físicamente que está vacío.
        spot.estado = "Disponible"
        spot.contenedor_id = None
        spot.ultima_revision = ahora_utc()
        spot.revisado_por = None

        # El contenedor conserva su último Spot conocido.
        db.session.add(movimiento)
        db.session.commit()

        return jsonify({
            "ok": True,
            "mensaje": "El Spot ahora está disponible.",
            "spot": {
                "id": spot.id,
                "estado": spot.estado
            },
            "contenedor": {
                "id": contenedor.id,
                "numero": contenedor.numero,
                "carrier": contenedor.carrier
            }
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al liberar Spot: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible liberar el Spot."
        }), 500


@spots_bp.route(
    "/api/spots/<string:spot_id>/asignar",
    methods=["PUT"]
)
def asignar_contenedor_spot(spot_id):
    try:
        datos = request.get_json(silent=True) or {}

        contenedor_id = str(
            datos.get("contenedor_id") or ""
        ).strip()

        confirmar_vacio_destino = (
            datos.get("confirmar_vacio_destino") is True
        )

        confirmar_vacio_anterior = (
            datos.get("confirmar_vacio_anterior") is True
        )

        observaciones = str(
            datos.get("observaciones") or ""
        ).strip() or None

        if not contenedor_id:
            return jsonify({
                "ok": False,
                "error": "Debes indicar el contenedor que deseas asignar."
            }), 400

        destino = (
            SpotInventario.query
            .filter_by(id=spot_id)
            .with_for_update()
            .first()
        )

        if not destino:
            return jsonify({
                "ok": False,
                "error": "El Spot seleccionado no existe."
            }), 404

        contenedor = (
            Contenedor.query
            .filter_by(id=contenedor_id)
            .with_for_update()
            .first()
        )

        if not contenedor:
            return jsonify({
                "ok": False,
                "error": "No se encontró el contenedor."
            }), 404

        if destino.estado == "Ocupado":
            return jsonify({
                "ok": False,
                "error": "El Spot seleccionado ya está ocupado."
            }), 409

        if destino.estado == "Sin revisar":
            if not confirmar_vacio_destino:
                return jsonify({
                    "ok": False,
                    "error": (
                        "Debes confirmar físicamente que el Spot "
                        "está vacío antes de asignarlo."
                    )
                }), 409

        elif destino.estado != "Disponible":
            return jsonify({
                "ok": False,
                "error": "El estado del Spot no es válido."
            }), 409

        anterior = (
            SpotInventario.query
            .filter_by(contenedor_id=contenedor.id)
            .with_for_update()
            .first()
        )

        if anterior and anterior.id == destino.id:
            return jsonify({
                "ok": False,
                "error": "El contenedor ya está asignado a ese Spot."
            }), 409

        if anterior and anterior.estado != "Ocupado":
            return jsonify({
                "ok": False,
                "error": (
                    "La asignación anterior del contenedor "
                    "no tiene un estado válido."
                )
            }), 409

        ahora = ahora_utc()

        ahora = ahora_utc()

        # Recuperar la última ubicación registrada del contenedor,
        # aunque todavía no esté vinculada a un Spot del inventario.
        tiene_ubicacion_anterior = bool(
            contenedor.patio
            or contenedor.ubicacion
            or contenedor.spot
        )

        spot_anterior_numero = None

        if contenedor.spot:
            spot_texto = str(contenedor.spot).strip()

            if spot_texto.isdigit():
                spot_anterior_numero = int(spot_texto)

        movimiento = MovimientoSpot(
            id=str(uuid.uuid4()),
            contenedor_id=contenedor.id,
            numero_contenedor=contenedor.numero,
            carrier=contenedor.carrier,
            tipo_movimiento=(
                "Movimiento"
                if anterior or tiene_ubicacion_anterior
                else "Asignación"
            ),
            patio_anterior=(
                anterior.patio if anterior else contenedor.patio
            ),
            area_anterior=(
                anterior.area if anterior else contenedor.ubicacion
            ),
            spot_anterior=(
                anterior.numero
                if anterior
                else spot_anterior_numero
            ),
            patio_nuevo=destino.patio,
            area_nueva=destino.area,
            spot_nuevo=destino.numero,
            estado_anterior=anterior.estado if anterior else None,
            estado_nuevo="Ocupado",
            actor_nombre=None,
            actor_perfil=None,
            observaciones=observaciones,
            fecha_hora=ahora
        )

        # Resolver el Spot anterior, si existe.
        if anterior:
            anterior.estado = (
                "Disponible"
                if confirmar_vacio_anterior
                else "Sin revisar"
            )
            anterior.contenedor_id = None
            anterior.ultima_revision = (
                ahora if confirmar_vacio_anterior else None
            )
            anterior.revisado_por = None

        # Asignar el contenedor al nuevo Spot.
        destino.estado = "Ocupado"
        destino.contenedor_id = contenedor.id
        destino.ultima_revision = ahora
        destino.revisado_por = None

        # Actualizar la ubicación actual del contenedor.
        contenedor.patio = destino.patio
        contenedor.ubicacion = destino.area
        contenedor.spot = str(destino.numero)

        db.session.add(movimiento)
        db.session.commit()

        return jsonify({
            "ok": True,
            "mensaje": "Contenedor asignado correctamente.",
            "tipo_movimiento": movimiento.tipo_movimiento,
            "contenedor": {
                "id": contenedor.id,
                "numero": contenedor.numero,
                "carrier": contenedor.carrier
            },
            "spot_nuevo": {
                "id": destino.id,
                "patio": destino.patio,
                "area": destino.area,
                "numero": destino.numero,
                "estado": destino.estado
            },
            "spot_anterior": (
                {
                    "id": anterior.id,
                    "estado": anterior.estado
                }
                if anterior else None
            )
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al asignar contenedor a Spot: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible asignar el contenedor."
        }), 500