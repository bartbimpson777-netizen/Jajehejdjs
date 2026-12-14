//! Shared collision, navigation and conquest simulation. Single threaded WASM.
use std::cell::RefCell;
use std::collections::VecDeque;
const S: usize = 331;
const N: usize = S * S;
const FAR: u16 = u16::MAX;
const STEP: [isize; 4] = [1, -1, S as isize, -(S as isize)];
#[derive(Clone, Copy)]
struct Solid {
    min: [f32; 3],
    max: [f32; 3],
}
impl Solid {
    fn contact(&self, x: f32, z: f32, r: f32, h: f32) -> bool {
        h < self.max[1]
            && (x - x.clamp(self.min[0], self.max[0])).powi(2)
                + (z - z.clamp(self.min[2], self.max[2])).powi(2)
                < r * r
    }
    fn ray(&self, origin: [f32; 3], dir: [f32; 3], limit: f32) -> f32 {
        let (mut a, mut b) = (0f32, limit);
        for i in [0, 2, 1] {
            if dir[i].abs() < 0.00001 {
                if origin[i] < self.min[i] || origin[i] > self.max[i] {
                    return limit;
                }
                continue;
            }
            let t = (self.min[i] - origin[i]) / dir[i];
            let u = (self.max[i] - origin[i]) / dir[i];
            a = a.max(t.min(u));
            b = b.min(t.max(u));
            if a > b {
                return limit;
            }
        }
        a
    }
}
fn cell(x: f32, z: f32) -> usize {
    (x.round().clamp(-164., 164.) + 165.) as usize
        + (z.round().clamp(-164., 164.) + 165.) as usize * S
}
fn coords(i: usize) -> (f32, f32) {
    ((i % S) as f32 - 165., (i / S) as f32 - 165.)
}
struct World {
    limit: f32,
    solids: Vec<Solid>,
    fields: Vec<Vec<u16>>,
}
impl World {
    fn clear(&self, x: f32, z: f32, r: f32, h: f32) -> bool {
        x.abs() + r < self.limit
            && z.abs() + r < self.limit
            && !self.solids.iter().any(|b| b.contact(x, z, r, h))
    }
    fn bake(&mut self, goal: usize, r: f32) {
        let mut costs = vec![FAR; N];
        // Rasterize inflated footprints once instead of testing every wall at every node.
        let mut blocked = vec![false; N];
        for b in &self.solids {
            for z in (b.min[2] - r).floor() as i32..=(b.max[2] + r).ceil() as i32 {
                for x in (b.min[0] - r).floor() as i32..=(b.max[0] + r).ceil() as i32 {
                    if b.contact(x as f32, z as f32, r, -100.) {
                        blocked[cell(x as f32, z as f32)] = true;
                    }
                }
            }
        }
        let mut q = VecDeque::new();
        costs[goal] = 0;
        q.push_back(goal);
        while let Some(i) = q.pop_front() {
            for d in STEP {
                let j = i.wrapping_add_signed(d);
                if j >= N || costs[j] != FAR {
                    continue;
                }
                let (x, z) = coords(j);
                if !blocked[j] && x.abs() + r < self.limit && z.abs() + r < self.limit {
                    costs[j] = costs[i] + 1;
                    q.push_back(j);
                }
            }
        }
        self.fields.push(costs)
    }
    fn steer(&self, field: usize, x: f32, z: f32) -> f32 {
        let i = cell(x, z);
        let f = &self.fields[field];
        let mut j = i;
        for d in STEP {
            let k = i.wrapping_add_signed(d);
            if f[k] < f[j] {
                j = k
            }
        }
        let (a, b) = coords(j);
        (a - x).atan2(z - b)
    }
}
thread_local! {static MAP:RefCell<World>=const {RefCell::new(World{limit:50.,solids:Vec::new(),fields:Vec::new()})};}
#[no_mangle]
pub extern "C" fn reset(limit: f32) {
    MAP.with(|m| {
        *m.borrow_mut() = World {
            limit,
            solids: vec![],
            fields: vec![],
        }
    })
}
#[no_mangle]
pub extern "C" fn wall(x: f32, z: f32, w: f32, h: f32, d: f32) {
    MAP.with(|m| {
        m.borrow_mut().solids.push(Solid {
            min: [x - w / 2., -30., z - d / 2.],
            max: [x + w / 2., h, z + d / 2.],
        })
    })
}
#[no_mangle]
pub extern "C" fn bake(x: f32, z: f32, r: f32) {
    MAP.with(|m| m.borrow_mut().bake(cell(x, z), r))
}
#[no_mangle]
pub extern "C" fn steer(f: usize, x: f32, z: f32) -> f32 {
    MAP.with(|m| m.borrow().steer(f, x, z))
}
#[no_mangle]
pub extern "C" fn cost(f: usize, x: f32, z: f32) -> u16 {
    MAP.with(|m| m.borrow().fields[f][cell(x, z)])
}
#[no_mangle]
pub extern "C" fn clear(x: f32, z: f32, r: f32, h: f32) -> bool {
    MAP.with(|m| m.borrow().clear(x, z, r, h))
}
#[no_mangle]
pub extern "C" fn trace(x: f32, y: f32, z: f32, a: f32, b: f32, c: f32, max: f32) -> f32 {
    MAP.with(|m| {
        m.borrow()
            .solids
            .iter()
            .fold(max, |l, s| s.ray([x, y, z], [a, b, c], l))
    })
}
#[no_mangle]
pub extern "C" fn capture(progress: f32, blue: i32, red: i32, dt: f32) -> f32 {
    let power = (blue - red).clamp(-3, 3) as f32;
    (progress + power.signum() * power.abs().sqrt() * dt * 0.34).clamp(-1., 1.)
}
// Target preference includes distance, current target memory, opposing vehicle and flag pressure.
#[no_mangle]
pub extern "C" fn priority(range: f32, same: bool, armor: bool, zone: bool, heavy: bool) -> f32 {
    range - (if same { 6. } else { 0. }) - (if zone { 5. } else { 0. })
        + if armor {
            if heavy {
                -10.
            } else {
                5.
            }
        } else {
            0.
        }
}
#[no_mangle]
pub extern "C" fn elevation(x: f32, z: f32) -> f32 {
    let edge = ((x.abs() - 17.) / 34.).clamp(0., 1.);
    let u = (x * 0.047).sin() * (z * 0.042).cos();
    let v = (z * 0.075 + x * 0.024).sin();
    let w = ((x - z) * 0.024).cos();
    (u * 6. + v * 2.7 + w * 3. + 4.) * edge + 1.25 * (z * 0.055).sin()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn obstruction() {
        reset(20.);
        wall(0., 0., 4., 2., 3.);
        assert_eq!(trace(0., 1., 8., 0., 0., -1., 30.), 6.5);
        assert_eq!(trace(0., 3., 8., 0., 0., -1., 30.), 30.);
        assert!(!clear(2.1, 0., 0.4, 0.));
        assert!(clear(0., 0., 0.45, 2.1));
    }
    #[test]
    fn route() {
        reset(25.);
        wall(0., 0., 8., 4., 2.);
        bake(0., -5., 0.6);
        assert!(cost(0, 0., 5.) > 10 && cost(0, 0., 5.) < 25);
        assert_eq!(cost(0, 0., 0.), FAR);
    }
    #[test]
    fn contested() {
        assert_eq!(capture(0.5, 2, 2, 1.), 0.5);
        assert_eq!(capture(-1., 3, 0, 6.), 1.);
        assert_eq!(capture(0., 0, 5, 3.), -1.);
    }
}
