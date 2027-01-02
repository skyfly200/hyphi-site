---
title: Folding the lily, part 1: the problem
date:
email: no
summary: I can fold this lily by hand. Getting a computer to fold it took a lot longer. This is the first part of how we worked it out.
image: lily-cup-photo-and-model.jpg
alt: Two pictures side by side. On the left, a photo of a white printed sheet folded into an open cup with tall and short points. On the right, the same shape as a gray 3D model.
credit: Left: a real printed sheet, halfway through the fold. Right: the 3D model at the same point.
---

Every Hyphi lily starts as a flat square sheet. It's 3D printed, with thin lines where the plastic bends. Fold it the right way and you get a flower.

I can do that with my hands. What I didn't have, for a long time, was a 3D model of the folded flower. I wanted one for the website, for videos, and as a base for new designs. So in December we set out to make one that folds the way the real sheet does.

## Why not just simulate it?

That was the first try: give a physics simulator the sheet and let it fold. The layers went straight through each other, and the tricky folds jammed. A simulator doesn't know which layer goes on top, or which fold comes first.

Next we tried it backwards, starting from the folded flower and opening it up. In the folded flower many layers lie almost flat against each other, and tiny errors put them in the wrong order.

Then we let a solver find its own way from the flat sheet. It stopped with parts of the flower 12 to 34 mm away from where they should be. The sheet is only 100 mm wide, so that's not a lily.

## Too many ways to start

The problem is the flat sheet itself. When everything is flat, every crease can go up or down, and lots of those choices look fine at first. My hands know which one makes a flower. The solver had no way to pick.

Guessing didn't help either. At one point there were three possible orders for the next folds. Two of them would have torn the paper.

## What changed

We stopped asking the computer to find the fold. Instead we treated the sheet as stiff panels on hinges, solved the finished shape first, and worked out each stage before it exactly. It also turned out that you only need to solve one eighth of the flower.

That's part 2.

[ask: Who is "we" in this series? The modeling was done with AI and checked against your folds and photos. Do you want a line that says so?]

Skyler
