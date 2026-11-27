
import random
from kivy.app import App
from kivy.uix.widget import Widget
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.slider import Slider
from kivy.uix.label import Label
from kivy.graphics import Color, Line, Rectangle
from kivy.core.window import Window


class CityMap(Widget):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.density = 8
        self.bind(size=self.draw_city, pos=self.draw_city)
        self.draw_city()

    def draw_city(self, *args):
        self.canvas.clear()

        w, h = self.width, self.height

        if w <= 0 or h <= 0:
            return

        random.seed()

        with self.canvas:
            # Tlo miasta
            Color(0.18, 0.30, 0.19, 1)
            Rectangle(pos=self.pos, size=self.size)

            # Losowe tereny zielone
            for _ in range(20):
                Color(0.12, 0.25, 0.14, 1)
                x = self.x + random.random() * w
                y = self.y + random.random() * h
                Rectangle(
                    pos=(x, y),
                    size=(random.randint(15, 40),
                          random.randint(15, 40))
                )

            # Drogi pionowe
            for i in range(self.density + 1):
                x = self.x + w * i / self.density
                points = []

                for j in range(5):
                    px = x + random.uniform(-12, 12)
                    py = self.y + h * j / 4
                    points.extend([px, py])

                Color(0.12, 0.12, 0.12, 1)
                Line(points=points, width=13, cap="round")

                Color(0.65, 0.65, 0.65, 1)
                Line(points=points, width=10, cap="round")

            # Drogi poziome
            for i in range(self.density + 1):
                y = self.y + h * i / self.density
                points = []

                for j in range(5):
                    px = self.x + w * j / 4
                    py = y + random.uniform(-12, 12)
                    points.extend([px, py])

                Color(0.12, 0.12, 0.12, 1)
                Line(points=points, width=13, cap="round")

                Color(0.65, 0.65, 0.65, 1)
                Line(points=points, width=10, cap="round")

            # Dodatkowe drogi lokalne
            for _ in range(self.density * 3):
                x1 = self.x + random.random() * w
                y1 = self.y + random.random() * h
                x2 = self.x + random.uniform(-80, 80)
                y2 = self.y + random.uniform(-80, 80)

                Color(0.12, 0.12, 0.12, 1)
                Line(points=[x1, y1, x2, y2],
                     width=8, cap="round")

                Color(0.55, 0.55, 0.55, 1)
                Line(points=[x1, y1, x2, y2],
                     width=6, cap="round")


class CityGeneratorApp(App):

    def build(self):
        Window.clearcolor = (0.08, 0.08, 0.08, 1)

        main = BoxLayout(
            orientation="vertical",
            padding=8,
            spacing=8
        )

        title = Label(
            text="CITY ROAD GENERATOR",
            size_hint_y=0.09,
            font_size="22sp",
            bold=True
        )
        main.add_widget(title)

        self.city = CityMap()
        main.add_widget(self.city)

        controls = BoxLayout(
            orientation="vertical",
            size_hint_y=0.23,
            spacing=5
        )

        controls.add_widget(
            Label(text="Gestosc drog", size_hint_y=0.3)
        )

        self.slider = Slider(
            min=3,
            max=15,
            value=8,
            step=1
        )
        controls.add_widget(self.slider)

        generate = Button(
            text="GENERUJ NOWE MIASTO",
            size_hint_y=0.55,
            background_color=(0.1, 0.5, 0.9, 1)
        )

        generate.bind(on_press=self.generate_city)
        controls.add_widget(generate)

        main.add_widget(controls)

        return main

    def generate_city(self, instance):
        self.city.density = int(self.slider.value)
        self.city.draw_city()


if __name__ == "__main__":
    CityGeneratorApp().run()
