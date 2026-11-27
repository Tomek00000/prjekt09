



import tkinter as tk
import random
import math


class CityRoadGenerator:

    def __init__(self, root):
        self.root = root
        self.root.title("CITY ROAD GENERATOR")
        self.root.geometry("1100x750")
        self.root.configure(bg="#202020")

        # MAPA MIASTA
        self.canvas = tk.Canvas(
            root,
            bg="#416b45",
            highlightthickness=0
        )
        self.canvas.pack(fill="both", expand=True, padx=10, pady=(10, 0))

        # SZARY PASEK
        controls = tk.Frame(root, bg="#777777", height=65)
        controls.pack(fill="x", padx=10, pady=10)
        controls.pack_propagate(False)

        tk.Label(
            controls,
            text="GESTOSC DROG:",
            fg="white",
            bg="#777777"
        ).pack(side="left", padx=10)

        self.density = tk.Scale(
            controls,
            from_=3,
            to=10,
            orient="horizontal",
            bg="#777777",
            fg="white",
            highlightthickness=0
        )
        self.density.set(6)
        self.density.pack(side="left")

        tk.Button(
            controls,
            text="GENERUJ MIASTO",
            command=self.generate,
            bg="#1685db",
            fg="white",
            font=("Arial", 11, "bold")
        ).pack(side="left", padx=10)

        # ZEGAR
        self.game_minutes = 8 * 60
        self.time_speed = 1
        self.time_running = True

        self.clock_label = tk.Label(
            controls,
            text="08:00",
            font=("Arial", 22, "bold"),
            fg="#00ff88",
            bg="#777777"
        )
        self.clock_label.pack(side="right", padx=20)

        tk.Button(
            controls,
            text="▶ START",
            command=self.start_time,
            bg="#16853b",
            fg="white",
            font=("Arial", 10, "bold"),
            relief="flat",
            padx=12
        ).pack(side="right", padx=4)

        tk.Button(
            controls,
            text="⏸ PAUZA",
            command=self.pause_time,
            bg="#bb7722",
            fg="white",
            font=("Arial", 10, "bold"),
            relief="flat",
            padx=12
        ).pack(side="right", padx=4)

        self.speed_button = tk.Button(
            controls,
            text="⏩ 1x",
            command=self.change_speed,
            bg="#1685db",
            fg="white",
            font=("Arial", 10, "bold"),
            relief="flat",
            padx=12
        )
        self.speed_button.pack(side="right", padx=4)

        self.canvas.bind("<Configure>", self.generate)

        self.generate()
        self.update_clock()

    # =====================================
    # ZEGAR
    # =====================================

    def update_clock(self):

        hours = (self.game_minutes // 60) % 24
        minutes = self.game_minutes % 60

        self.clock_label.config(
            text=f"{hours:02d}:{minutes:02d}"
        )

        if self.time_running:
            self.game_minutes += self.time_speed

        self.root.after(1000, self.update_clock)

    def start_time(self):
        self.time_running = True

    def pause_time(self):
        self.time_running = False

    def change_speed(self):

        speeds = [1, 2, 5, 10]
        index = speeds.index(self.time_speed)
        index = (index + 1) % len(speeds)

        self.time_speed = speeds[index]

        self.speed_button.config(
            text=f"⏩ {self.time_speed}x"
        )

    # =====================================
    # ODLEGLOSC PUNKTU OD ODCINKA
    # =====================================

    def point_segment_distance(self, p, a, b):

        px, py = p
        ax, ay = a
        bx, by = b

        dx = bx - ax
        dy = by - ay

        length = dx * dx + dy * dy

        if length == 0:
            return math.hypot(px - ax, py - ay)

        t = ((px-ax)*dx + (py-ay)*dy) / length
        t = max(0, min(1, t))

        nearest = (
            ax + t * dx,
            ay + t * dy
        )

        return math.dist(p, nearest)

    # =====================================
    # KOLIZJE DROG
    # =====================================

    def road_collision(
        self, start, end, roads,
        own_points=None, first_segment=False
    ):

        for i in range(1, 11):

            t = i / 10

            px = start[0] + (end[0] - start[0]) * t
            py = start[1] + (end[1] - start[1]) * t

            point = (px, py)

            if first_segment and t < 0.4:
                continue

            for points, road_width in roads:

                clearance = 21 + road_width / 2 - 7

                for j in range(len(points) - 1):

                    distance = self.point_segment_distance(
                        point,
                        points[j],
                        points[j + 1]
                    )

                    if distance < clearance:
                        return True

            if own_points and len(own_points) > 2:

                for j in range(len(own_points) - 2):

                    distance = self.point_segment_distance(
                        point,
                        own_points[j],
                        own_points[j + 1]
                    )

                    if distance < 19:
                        return True

        return False

    # =====================================
    # GENEROWANIE DROGI
    # =====================================

    def grow_road(
        self, start, direction, segments,
        width, height, existing_roads,
        road_width, host=None
    ):

        points = [start]
        angle = direction

        for step in range(segments):

            distance = random.randint(38, 75)
            turn = random.uniform(-0.30, 0.30)

            angles = [
                angle + turn,
                angle + turn + 0.15,
                angle + turn - 0.15,
                angle + turn + 0.30,
                angle + turn - 0.30
            ]

            accepted = False

            for new_angle in angles:

                nx = points[-1][0] + math.cos(new_angle) * distance
                ny = points[-1][1] + math.sin(new_angle) * distance

                if not (
                    25 < nx < width - 25
                    and 25 < ny < height - 25
                ):
                    continue

                end = (nx, ny)

                if self.road_collision(
                    points[-1],
                    end,
                    existing_roads,
                    points,
                    first_segment=(step == 0 and host is not None)
                ):
                    continue

                points.append(end)
                angle = new_angle
                accepted = True
                break

            if not accepted:
                break

        if len(points) < 3:
            return None

        return points

    # =====================================
    # SIEC DROG
    # =====================================

    def generate_roads(self, width, height, density):

        roads = []

        start = (
            random.randint(int(width * 0.2), int(width * 0.4)),
            random.randint(int(height * 0.3), int(height * 0.7))
        )

        direction = random.uniform(-0.8, 0.8)

        main = self.grow_road(
            start, direction, random.randint(7, 11),
            width, height, roads, 17
        )

        if main:
            roads.append((main, 17))

        for _ in range(density + 3):

            if not roads:
                break

            parent, _ = random.choice(roads)

            if len(parent) < 4:
                continue

            index = random.randint(1, len(parent) - 2)
            point = parent[index]

            before = parent[index - 1]
            after = parent[index + 1]

            base_angle = math.atan2(
                after[1] - before[1],
                after[0] - before[0]
            )

            direction = base_angle + random.choice([
                -1.15, 1.15, -1.45, 1.45
            ])

            branch_width = random.choice([7, 8, 9, 10])

            branch = self.grow_road(
                point, direction, random.randint(3, 6),
                width, height, roads, branch_width,
                host=point
            )

            if branch:
                roads.append((branch, branch_width))

        for _ in range(max(2, density // 2)):

            if not roads:
                break

            parent, _ = random.choice(roads)

            if len(parent) < 4:
                continue

            index = random.randint(1, len(parent) - 2)
            point = parent[index]

            before = parent[index - 1]
            after = parent[index + 1]

            angle = math.atan2(
                after[1] - before[1],
                after[0] - before[0]
            )

            angle += random.choice([-1, 1]) * random.uniform(0.9, 1.5)

            local = self.grow_road(
                point, angle, random.randint(2, 4),
                width, height, roads, 6,
                host=point
            )

            if local:
                roads.append((local, 6))

        return roads

    # =====================================
    # CHODNIKI
    # =====================================

    def draw_sidewalks(self, roads):

        for points, road_width in roads:

            flat = []

            for x, y in points:
                flat.extend([x, y])

            sidewalk_width = road_width + 14

            self.canvas.create_line(
                *flat,
                fill="#b9b9b0",
                width=sidewalk_width,
                smooth=True,
                splinesteps=24,
                capstyle=tk.ROUND,
                joinstyle=tk.ROUND
            )

    # =====================================
    # ASFALT
    # =====================================

    def draw_road(self, points, road_width):

        flat = []

        for x, y in points:
            flat.extend([x, y])

        self.canvas.create_line(
            *flat,
            fill="#242424",
            width=road_width + 4,
            smooth=True,
            splinesteps=24,
            capstyle=tk.ROUND,
            joinstyle=tk.ROUND
        )

        self.canvas.create_line(
            *flat,
            fill="#777777",
            width=road_width,
            smooth=True,
            splinesteps=24,
            capstyle=tk.ROUND,
            joinstyle=tk.ROUND
        )

        if road_width >= 12:

            self.canvas.create_line(
                *flat,
                fill="#e6d477",
                width=1,
                dash=(10, 12),
                smooth=True
            )

    # =====================================
    # BEZPIECZENSTWO BUDYNKOW
    # =====================================

    def building_safe(self, rect, roads, buildings, parks):

        x, y, w, h = rect

        tests = [
            (x, y),
            (x + w, y),
            (x, y + h),
            (x + w, y + h),
            (x + w / 2, y + h / 2)
        ]

        for points, road_width in roads:

            clearance = road_width / 2 + 17

            for i in range(len(points) - 1):

                for p in tests:

                    if self.point_segment_distance(
                        p, points[i], points[i + 1]
                    ) < clearance:
                        return False

        for bx, by, bw, bh in buildings:

            gap = 8

            if (
                x < bx + bw + gap
                and x + w > bx - gap
                and y < by + bh + gap
                and y + h > by - gap
            ):
                return False

        for px, py, pw, ph in parks:

            if (
                x < px + pw
                and x + w > px
                and y < py + ph
                and y + h > py
            ):
                return False

        return True

    # =====================================
    # BUDYNKI
    # =====================================

    def create_buildings(self, width, height, roads, parks):

        buildings = []

        max_buildings = 45

        for points, road_width in roads:

            if len(points) < 3:
                continue

            for i in range(1, len(points) - 1, 3):

                if len(buildings) >= max_buildings:
                    break

                p1 = points[i - 1]
                p2 = points[i + 1]

                angle = math.atan2(
                    p2[1] - p1[1],
                    p2[0] - p1[0]
                )

                for side in [-1, 1]:

                    if random.random() < 0.35:
                        continue

                    w = random.randint(19, 30)
                    h = random.randint(19, 30)

                    distance = road_width / 2 + random.randint(25, 48)

                    bx = points[i][0] - math.sin(angle) * distance * side
                    by = points[i][1] + math.cos(angle) * distance * side

                    x = bx - w / 2
                    y = by - h / 2

                    if (
                        x < 5 or y < 5
                        or x + w > width - 5
                        or y + h > height - 5
                    ):
                        continue

                    rect = (x, y, w, h)

                    if not self.building_safe(
                        rect, roads, buildings, parks
                    ):
                        continue

                    buildings.append(rect)

        for x, y, w, h in buildings:

            color = random.choice([
                "#b9aa91",
                "#a7a29a",
                "#858b91",
                "#c2b9a8",
                "#777e83",
                "#d0b08a"
            ])

            self.canvas.create_rectangle(
                x, y, x + w, y + h,
                fill=color,
                outline="#444444"
            )

    # =====================================
    # PARKI
    # =====================================

    def create_parks(self, width, height):

        parks = []

        for _ in range(7):

            w = random.randint(55, 105)
            h = random.randint(45, 90)

            x = random.randint(10, width - w - 10)
            y = random.randint(10, height - h - 10)

            parks.append((x, y, w, h))

            self.canvas.create_rectangle(
                x, y, x + w, y + h,
                fill="#315d38",
                outline=""
            )

            for _ in range(random.randint(3, 8)):

                tx = random.randint(x + 5, x + w - 10)
                ty = random.randint(y + 5, y + h - 10)

                self.canvas.create_oval(
                    tx, ty, tx + 10, ty + 10,
                    fill="#244b2c",
                    outline=""
                )

        return parks

    # =====================================
    # GENEROWANIE MIASTA
    # =====================================

    def generate(self, event=None):

        self.canvas.delete("all")

        width = self.canvas.winfo_width()
        height = self.canvas.winfo_height()

        if width < 300 or height < 300:
            return

        random.seed()

        self.canvas.create_rectangle(
            0, 0, width, height,
            fill="#416b45",
            outline=""
        )

        density = min(10, self.density.get())

        roads = self.generate_roads(
            width, height, density
        )

        parks = self.create_parks(width, height)

        self.draw_sidewalks(roads)

        for points, road_width in roads:
            self.draw_road(points, road_width)

        self.create_buildings(
            width, height, roads, parks
        )

        self.canvas.create_text(
            15, 15,
            text="CITY ROAD GENERATOR",
            fill="white",
            font=("Arial", 16, "bold"),
            anchor="nw"
        )


if __name__ == "__main__":

    root = tk.Tk()
    app = CityRoadGenerator(root)
    root.mainloop()



