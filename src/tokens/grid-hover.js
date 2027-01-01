//This code draws on from Eriku33's Image Hover: https://github.com/Eriku33/Foundry-VTT-Image-Hover
import {ACTOR_TYPES} from "../constants.js";
import {HLMApplication} from "../sheets/application.js";

/**
 * Copy Placeable HUD template
 */
export class GridHoverHUD extends HLMApplication {
	static DEFAULT_OPTIONS = {
		//The template's own element carries the styling and position classes, so this
		//wrapper has none: a positioned wrapper would hold it in the top left corner
		id: "grid-hover-hud",
		window: {
			frame: false,
			positioned: false,
			minimizable: false,
			resizable: false
		}
	};

	static PARTS = {
		main: {
			template:
				"systems/fathomlessgears/templates/grid-hover-template.html"
		}
	};

	actor;

	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		if (!actor) return context;
		let grid = actor.grid;

		context.grid = grid;
		context.lockPrompt = this.getLockPrompt();
		context.interactive = actor.testUserPermission(
			game.user,
			CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
		);
		context.position = game.settings.get(
			"fathomlessgears",
			"gridHUDPosition"
		);

		if (actor.type == ACTOR_TYPES.fish) {
			const hp = grid.calculateHP();
			const tranq = Math.min(actor.getConditionValue("tranq"), 3);
			const catchCounters = actor.getConditionValue("catchcounter");
			const effectiveHP = Math.max(hp - tranq - catchCounters, 0);
			context.hp = `${game.i18n.localize("GRID.remainingHP")}: ${effectiveHP}`;
			context.hpBreakdown = `(${hp} HP`;
			if (tranq) {
				context.hpBreakdown = context.hpBreakdown.concat(
					` - ${tranq} ${game.i18n.localize("CONDITIONS.tranq")}`
				);
			}
			if (catchCounters) {
				context.hpBreakdown = context.hpBreakdown.concat(
					` - ${catchCounters} ${game.i18n.localize("CONDITIONS.catchcounter")}`
				);
			}
			context.hpBreakdown = context.hpBreakdown.concat(")");
		}

		return context;
	}

	/**
	 * Whether an actor has a grid that this user may see
	 */
	canShowGrid(actor) {
		return (
			actor?.getFlag("fathomlessgears", "interactiveGrid") &&
			actor.testUserPermission(
				game.user,
				CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER
			)
		);
	}

	/**
	 * check requirements then show grid
	 */
	checkShowGridRequirements(actor) {
		setTimeout(() => {
			if (this.canShowGrid(actor)) {
				game.gridHover.assignActor(actor);
			} else {
				if (!this.lock) {
					game.gridHover.clear();
				}
			}
		}, 0);
	}

	_onRender(context, options) {
		super._onRender(context, options);
		GridHoverHUD.updateSidebarOffset();
		GridHoverHUD.updateLeftOffset();
		this.actor?.grid.activateListeners(this.element);
	}

	/**
	 * Keeps the HUD's right-aligned positions flush against the sidebar tabs
	 * column (the always-visible row of menu buttons), rather than the fixed
	 * --sidebar-width (300px), which only matches the full expanded sidebar
	 * panel's width. #sidebar-content collapses off-screen by default in v13,
	 * leaving only the ~48px #sidebar-tabs column visible - a HUD positioned at
	 * a fixed 300px then floats in empty space well short of that column, and
	 * conversely sits partly behind the tabs column once the sidebar expands
	 * (which adds its own width on top of the 300px).
	 *
	 * Deliberately computed from #sidebar-tabs' and #sidebar-content's own
	 * *widths*, not from a measured position like getBoundingClientRect().left -
	 * #sidebar-content's expand/collapse is driven by an animated margin (see
	 * styles/canvas.css' transition on .grid-hover-hud), so #sidebar-tabs'
	 * position is mid-flight for the 250ms after toggling and a position
	 * measurement taken then reflects the *previous* state, not the one being
	 * animated to (visibly one click behind, flipping to the wrong spot on each
	 * toggle). Width, unlike position, isn't part of that animation and is
	 * correct immediately, which also means this can update the instant the
	 * sidebar starts transitioning instead of waiting for it to finish - letting
	 * the HUD's own `right` transition (see the CSS) run in sync with it rather
	 * than jumping only after the sidebar has already finished moving.
	 */
	static updateSidebarOffset() {
		const tabs = document.getElementById("sidebar-tabs");
		if (!tabs) return;
		const content = document.getElementById("sidebar-content");
		const expanded = content?.classList.contains("expanded");
		let offset = tabs.getBoundingClientRect().width;
		if (expanded) {
			offset += content.getBoundingClientRect().width;
		} else {
			offset += parseFloat(window.getComputedStyle(tabs).paddingRight);
		}
		document.documentElement.style.setProperty(
			"--grid-hud-sidebar-offset",
			`${offset}px`
		);
	}

	/**
	 * Same idea as updateSidebarOffset, but for the left-aligned positions:
	 * keeps the HUD clear of the scene controls toolbar, which sits flush at the
	 * actual top-left corner - a HUD positioned at a hardcoded `left: 0` sits
	 * directly on top of it. Its width isn't fixed the way the old
	 * --sidebar-width assumption was for the sidebar: it depends on how many
	 * columns of tool icons the currently active control set needs
	 * (--control-columns) and the page's UI scale setting, so it's measured
	 * directly off the DOM rather than assumed, the same way as the sidebar.
	 *
	 * Measures #ui-left-column-1 (the toolbar itself), not its parent #ui-left -
	 * #ui-left is a much wider (width: 50% of the screen) invisible positioning
	 * container for left-side UI in general, not the visible boundary of the
	 * toolbar, so measuring it put the HUD roughly at screen-center instead of
	 * just past the toolbar.
	 */
	static updateLeftOffset() {
		const column = document.getElementById("ui-left-column-1");
		if (!column) return;
		const offset = column.getBoundingClientRect().right;
		document.documentElement.style.setProperty(
			"--grid-hud-left-offset",
			`${offset}px`
		);
	}

	/**
	 * Activates a grid HUD
	 * @param {HLMActor} actor The actor being hovered (fom token or sidebar)
	 */
	assignActor(actor) {
		this.actor = actor;
		if (this.state === this.constructor.RENDER_STATES.CLOSING) {
			this.awaitingRefresh = true;
		} else {
			this.render({force: true});
		}
	}

	/**
	 * Removes the token grid HUD
	 */
	clear() {
		this.actor = null;
		//No animation: a frameless window has none, and Foundry would wait 1 s for it
		this.close({animate: false}).then(() => {
			if (this.awaitingRefresh && this.actor) {
				this.render({force: true});
			}
		});
	}

	/**
	 * toggles on/off grid lock
	 */
	toggleLock() {
		const showOnHover = game.settings.get(
			"fathomlessgears",
			"gridHUDOnHover"
		);
		const showOnSidebarHover = game.settings.get(
			"fathomlessgears",
			"gridHUDOnSidebarHover"
		);
		if (this.lock) {
			this.lock = false;
			if (
				(!this.hovering || !showOnHover) &&
				(!this.hoveringSidebar || !showOnSidebarHover)
			) {
				this.clear();
			}
		} else {
			//Pinning with no grid on show would hide every later one until unpinned
			const actor = this.hovering
				? this.hoveredToken.actor
				: this.hoveredSidebarActor;
			if (!this.canShowGrid(actor)) return;
			if (this.hovering) {
				this.lock = true;
				if (!showOnHover || !this.actor) {
					this.checkShowGridRequirements(this.hoveredToken.actor);
				}
			} else if (this.hoveringSidebar) {
				this.lock = true;
				if (!showOnSidebarHover || !this.actor) {
					this.checkShowGridRequirements(this.hoveredSidebarActor);
				}
			}
		}
	}

	/**
	 * Create a Grid HUD manager and attach it to the game
	 */
	static addGridHUD() {
		game.gridHover = new GridHoverHUD();
		game.gridHover.initialiseHooks();
	}

	initialiseHooks() {
		/**
		 * Display grid when user hovers mouse over a actor
		 * Must be used on the token layer and have relevant actor permissions (configurable settings by the game master)
		 * @param {*} token passed in token
		 * @param {Boolean} hovered if token is mouseovered
		 */
		Hooks.on("hoverToken", (token, hovered) => {
			game.gridHover.hoveredToken = token;
			game.gridHover.hovering = hovered;
			const showOnHover = game.settings.get(
				"fathomlessgears",
				"gridHUDOnHover"
			);
			if (showOnHover && canvas.tokens.active) {
				if (game.gridHover.lock) {
					return;
				}
				if (!hovered) {
					game.gridHover.clear();
					return;
				}
				game.gridHover.checkShowGridRequirements(token.actor);
			}
		});

		Hooks.on("preUpdateToken", () => clearGrid());
		Hooks.on("deleteToken", () => clearGrid());
		Hooks.on("closeSettingsConfig", () => clearGrid());
		//The HUD's own close must not clear the actor it is about to show next
		Hooks.on("closeApplicationV2", (app) => {
			if (app !== game.gridHover) clearGrid();
		});
		Hooks.on("closeActorSheet", () => clearGrid());
		Hooks.on("updateActor", (...args) => refreshGrid(...args));
		Hooks.on("updateActiveEffect", (condition) =>
			refreshGrid(condition.parent)
		);
		Hooks.on("deleteActiveEffect", (condition) =>
			refreshGrid(condition.parent)
		);
		Hooks.on("createActiveEffect", (condition) =>
			refreshGrid(condition.parent)
		);

		//Keep the HUD flush against the sidebar tabs column and the scene controls
		//toolbar even if the sidebar is expanded/collapsed, the active tool changes
		//the controls layout, or the window is resized while the HUD is already
		//open (locked) and nothing else happens to trigger a fresh render meanwhile.
		Hooks.on("collapseSidebar", () => GridHoverHUD.updateSidebarOffset());
		//Foundry sets the toolbar's new width just after this hook
		Hooks.on("renderSceneControls", () =>
			setTimeout(() => GridHoverHUD.updateLeftOffset(), 0)
		);
		window.addEventListener("resize", () => {
			GridHoverHUD.updateSidebarOffset();
			GridHoverHUD.updateLeftOffset();
		});
	}

	getLockPrompt() {
		let keyString = game.keybindings.get("fathomlessgears", "pinGrid")[0]
			.key;
		keyString = keyString.replace("Key", "");
		if (!this.lock) {
			return game.i18n
				.localize("GRIDHUD.lockON")
				.replace("_KEY_", keyString);
		} else {
			return game.i18n
				.localize("GRIDHUD.lockOFF")
				.replace("_KEY_", keyString);
		}
	}

	refresh() {
		if (this.rendered) {
			refreshGrid(this.actor);
		}
	}
}

/**
 * Clear grid
 */
function clearGrid() {
	if (game.gridHover) {
		if (!game.gridHover.lock) {
			game.gridHover.clear();
		}
	}
}

/**
 * When an actor is modified, check if the current HUD needs to refresh
 * @param {HLMActor} actor The actor that has been updated
 */
function refreshGrid(actor) {
	if (game.gridHover?.rendered && game.gridHover.actor?._id == actor?.id) {
		//The grid may have been removed while the HUD was pinned. Check the actor on show:
		//unlinked tokens of one actor share its id
		if (
			!game.gridHover.actor?.getFlag("fathomlessgears", "interactiveGrid")
		) {
			game.gridHover.lock = false;
			game.gridHover.clear();
			return;
		}
		setTimeout(() => {
			if (game.gridHover.actor?.grid) {
				game.gridHover.render({force: true});
			}
		}, 20);
	}
}

/**
 * Wires up grid HUD hover behaviour on the actors sidebar.
 * Uses a single delegated listener so partial re-renders of the directory
 * (e.g. folder expand/collapse) don't lose or duplicate listeners.
 * @param {HTMLElement} html The rendered actors sidebar element
 */
export function addGridHudToSidebar(html) {
	if (html.dataset.gridHudBound) return;
	html.dataset.gridHudBound = "true";

	let hoveredEntryId = null;
	html.addEventListener("mouseover", (ev) => {
		const actorEntry = ev.target.closest("li.directory-item.entry.actor");
		const actorId = actorEntry?.dataset.entryId ?? null;
		if (actorId === hoveredEntryId) return;
		hoveredEntryId = actorId;
		if (!actorId) {
			game.gridHover.hoveredSidebarActor = null;
			game.gridHover.hoveringSidebar = false;
			clearGrid();
			return;
		}

		const showOnHover = game.settings.get(
			"fathomlessgears",
			"gridHUDOnSidebarHover"
		);
		const actor = game.actors.get(actorId);
		game.gridHover.hoveredSidebarActor = actor;
		game.gridHover.hoveringSidebar = true;
		if (showOnHover) {
			if (game.gridHover.lock) {
				return;
			}
			game.gridHover.checkShowGridRequirements(actor);
		}
	});
	html.addEventListener("mouseleave", () => {
		hoveredEntryId = null;
		game.gridHover.hoveredSidebarActor = null;
		game.gridHover.hoveringSidebar = false;
		clearGrid();
	});
}
