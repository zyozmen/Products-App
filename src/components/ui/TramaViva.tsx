import { useEffect, useRef } from 'react';

interface TramaVivaProps {
    fondo?: string;
    apagado?: string;
    encendido?: string;
    ocre?: string;
    celdasPorAncho?: number;
    radioCentro?: number;
    marco?: boolean;
    exiting?: boolean;
}

interface Modulo {
    x: number;
    y: number;
    s: number;
    delay: number;
    borde: number;
}

const MOTIVO = [
    [2.5, 0.5],
    [1.5, 1.5],
    [3.5, 1.5],
    [0.5, 2.5],
    [4.5, 2.5],
    [1.5, 3.5],
    [3.5, 3.5],
    [2.5, 4.5],
] as const;

const hexToRgb = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));

function TramaViva({
    fondo = '#132718',
    apagado = '#1B3621',
    encendido = '#2F8A43',
    ocre = '#7F601A',
    celdasPorAncho = 18,
    radioCentro = 0.43,
    marco = true,
    exiting = false,
}: TramaVivaProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const exitRef = useRef<number | null>(null);

    useEffect(() => {
        if (exiting && exitRef.current === null) {
            exitRef.current = performance.now();
        } else if (!exiting) {
            exitRef.current = null;
        }
    }, [exiting]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const host = canvas?.parentElement;
        const context = canvas?.getContext('2d');

        if (!canvas || !host || !context) {
            return;
        }

        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        const colorOff = hexToRgb(apagado);
        const colorOn = hexToRgb(encendido);
        const startedAt = performance.now();
        let width = 0;
        let height = 0;
        let modules: Modulo[] = [];
        let animationFrame = 0;
        let visible = true;
        let pointerX: number | null = null;
        let pointerY: number | null = null;

        const buildPattern = () => {
            const pixelRatio = window.devicePixelRatio || 1;
            const bounds = host.getBoundingClientRect();
            width = bounds.width;
            height = bounds.height;
            canvas.width = width * pixelRatio;
            canvas.height = height * pixelRatio;
            context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

            const cellSize = width / celdasPorAncho;
            const unit = cellSize / 6;
            const clearRadius = height * radioCentro;
            modules = [];

            for (let tileY = -1; tileY < height / cellSize + 1; tileY += 1) {
                for (let tileX = -1; tileX < width / cellSize + 1; tileX += 1) {
                    for (const [offsetX, offsetY] of MOTIVO) {
                        const x = tileX * cellSize + offsetX * unit;
                        const y = tileY * cellSize + offsetY * unit;
                        const distance = Math.hypot(x - width / 2, y - height / 2);

                        if (distance < clearRadius) {
                            continue;
                        }

                        modules.push({
                            x,
                            y,
                            s: unit * 0.92,
                            delay: (y / height) * 1.1 + Math.random() * 0.25,
                            borde: Math.min(1, (distance - clearRadius) / (unit * 6)),
                        });
                    }
                }
            }
        };

        const blend = (amount: number) =>
            `rgb(${colorOff.map((channel, index) => Math.round(channel + (colorOn[index] - channel) * amount)).join(',')})`;

        const draw = (now: number) => {
            animationFrame = requestAnimationFrame(draw);
            if (!visible || !width || !height) {
                return;
            }

            const elapsed = (now - startedAt) / 1000;
            const centerX = width / 2;
            const centerY = height / 2;
            const clearRadius = height * radioCentro;
            const pointerRadiusSquared = (width * 0.09) ** 2;
            const exitElapsed = exitRef.current === null ? -1 : (now - exitRef.current) / 1000;

            context.globalAlpha = 1;
            context.fillStyle = fondo;
            context.fillRect(0, 0, width, height);

            for (const module of modules) {
                const entrance = reduceMotion
                    ? 1
                    : Math.min(1, Math.max(0, (elapsed - module.delay) / 0.35));

                if (entrance <= 0) {
                    continue;
                }

                let brightness = 0;
                if (!reduceMotion) {
                    brightness += Math.max(0, Math.sin((module.x + module.y) * 0.012 - elapsed * 1.1)) ** 8 * 0.45;
                }
                if (pointerX !== null && pointerY !== null) {
                    brightness +=
                        Math.exp(
                            -((module.x - pointerX) ** 2 + (module.y - pointerY) ** 2) /
                                (2 * pointerRadiusSquared),
                        ) * 0.9;
                }
                if (exitElapsed >= 0) {
                    brightness +=
                        Math.exp(
                            -(
                                (
                                    (Math.hypot(module.x - centerX, module.y - centerY) -
                                        exitElapsed * width * 0.7) /
                                    (width * 0.06)
                                ) ** 2
                            ),
                        ) * 1.1;
                }

                context.globalAlpha = entrance * (0.55 + 0.45 * module.borde);
                context.fillStyle = blend(Math.min(1, brightness));
                context.fillRect(module.x - module.s / 2, module.y - module.s / 2, module.s, module.s);
            }

            context.globalAlpha = 1;
            context.strokeStyle = apagado;
            context.lineWidth = 1;
            context.beginPath();
            context.arc(centerX, centerY, clearRadius, 0, Math.PI * 2);
            context.stroke();

            if (marco) {
                const inset = Math.min(width, height) * 0.035;
                const innerInset = inset + Math.min(width, height) * 0.012;
                context.globalAlpha = reduceMotion
                    ? 1
                    : Math.min(1, Math.max(0, (elapsed - 0.9) / 0.6));
                context.strokeStyle = ocre;
                context.lineWidth = 1;
                context.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
                context.lineWidth = 0.5;
                context.strokeRect(innerInset, innerInset, width - 2 * innerInset, height - 2 * innerInset);
            }
        };

        const movePointer = (event: PointerEvent) => {
            const bounds = host.getBoundingClientRect();
            pointerX = event.clientX - bounds.left;
            pointerY = event.clientY - bounds.top;
        };
        const leavePointer = () => {
            pointerX = null;
            pointerY = null;
        };
        const updateVisibility = () => {
            visible = !document.hidden;
        };

        const resizeObserver =
            typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(buildPattern);
        const intersectionObserver =
            typeof IntersectionObserver === 'undefined'
                ? null
                : new IntersectionObserver(([entry]) => {
                      visible = entry.isIntersecting && !document.hidden;
                  });

        buildPattern();
        resizeObserver?.observe(host);
        intersectionObserver?.observe(host);
        host.addEventListener('pointermove', movePointer);
        host.addEventListener('pointerleave', leavePointer);
        window.addEventListener('resize', buildPattern);
        document.addEventListener('visibilitychange', updateVisibility);
        animationFrame = requestAnimationFrame(draw);

        return () => {
            cancelAnimationFrame(animationFrame);
            resizeObserver?.disconnect();
            intersectionObserver?.disconnect();
            host.removeEventListener('pointermove', movePointer);
            host.removeEventListener('pointerleave', leavePointer);
            window.removeEventListener('resize', buildPattern);
            document.removeEventListener('visibilitychange', updateVisibility);
        };
    }, [fondo, apagado, encendido, ocre, celdasPorAncho, radioCentro, marco]);

    return <canvas ref={canvasRef} className="trama-viva-canvas" aria-hidden="true" />;
}

export default TramaViva;
