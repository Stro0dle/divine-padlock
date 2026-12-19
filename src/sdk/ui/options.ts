import type { Placement } from "./layout";

export interface Box extends Placement {
    parent?: HTMLElement
    style?: Partial<CSSStyleDeclaration>
    className?: string
}

export interface ButtonOptions extends Box {
    text?: string
    icon?: string | SVGElement
    variant?: "primary" | "secondary" | "ghost" | "danger"
    tooltip?: string
    href?: string
    onClick?: () => void
    disabled?: () => boolean
}

export interface TextOptions extends Box {
    text: string
    tone?: "muted" | "small" | "warning"
    tag?: "p" | "span" | "div"
    align?: "left" | "center" | "right"
}

export interface InputOptions extends Box {
    value?: string
    placeholder?: string
    multiline?: boolean
    type?: string
    maxLength?: number
    inputMode?: HTMLInputElement["inputMode"]
    onChange?: (value: string) => void
    onInput?: (value: string) => void
    disabled?: () => boolean
}

export interface ToggleOptions extends Box {
    label: string
    description?: string
    checked: boolean | (() => boolean)
    onChange?: (checked: boolean) => void
    disabled?: () => boolean
}

export interface SegmentedOptions<T> extends Box {
    items: readonly { label: string; value: T }[]
    value: T | (() => T)
    onChange?: (value: T) => void
    isDisabled?: (value: T) => boolean
    menu?: boolean
    label?: string
}

export interface SelectOptions extends Box {
    options: { value: string; label: string; group?: string; disabled?: boolean }[]
    value: string
    onChange?: (value: string) => void
}

export interface SectionOptions extends Box {
    title?: string
    description?: string
    aside?: Node[]
}

export interface RowOptions extends Box {
    label: string
    description?: string
}

export interface NavItem {
    label: string
    icon?: SVGElement
    load: (page: HTMLElement) => void
    run?: () => void
    unload?: () => void
}

export interface NavOptions {
    items: NavItem[]
    initial?: number
    onSelect?: (index: number) => void
    note?: string
}

export interface NavHandle {
    column: HTMLElement
    select(index: number): void
}
